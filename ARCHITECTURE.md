# Architecture

Data Room lets a signed-in user keep PDF files in data rooms with nested Folders. The repository has two deployable
packages and a root that only holds shared tooling:

- `backend/`: an Express API over Postgres (Prisma), with uploaded files on the local filesystem.
- `frontend/`: a React single-page app (Create React App with craco, React Router 7, TanStack Query, Tailwind CSS,
  Radix UI primitives).
- root: ESLint, Prettier, knip, husky and the commands that run each package's scripts.

Each of the three has its own `package-lock.json` (no npm workspaces); each package builds its own Docker image with
its directory as the build context.

The database schema is [`backend/prisma/schema.prisma`](backend/prisma/schema.prisma). The HTTP API (envelopes, error
codes, endpoints) is pinned by the backend integration tests in `backend/test/`.

## Authentication

Sign-in is with Google only, through [Better Auth](https://www.better-auth.com) inside the backend
(`backend/src/adapters/betterAuth.ts`). Its endpoints are mounted under `/api/auth/*`: the frontend's Better Auth
client (`frontend/src/lib/authClient.ts`) asks `POST /api/auth/sign-in/social` for the Google URL, Google returns the
browser to `<SITE_URL>/api/auth/callback/google`, and Better Auth then sends it back to the site. Better Auth owns the
`users` table and adds `sessions`, `accounts` (the Google account) and `verifications` (the OAuth state of a sign-in
in progress). It creates the user the first time they sign in.

The session is an httpOnly cookie signed with `BETTER_AUTH_SECRET`, on the site's own origin: nginx forwards `/api`,
so the browser sends it with every API request. There is no token in JavaScript and no `Authorization` header. Only
`ALLOWED_ORIGINS` may call the auth endpoints and be returned to. Better Auth's own rate limit is off: behind the two
proxies it would see only them, while the app's limit counts each client.

`backend/src/middleware/auth.ts` is mounted in front of every `/api` route except `GET /api/health`, the file content
route and Better Auth's own endpoints. It reads the session once per request (`auth.api.getSession` with the request
headers) and puts the session's user on the request. `GET /api/auth/me` returns that user's profile.

## Backend

### App factory, ports and adapters

`createApp` in `backend/src/app.ts` builds the Express app from its dependencies and does nothing else: no
environment reads and no `listen`.

```ts
createApp({ db, storage, fileUrls, sessions, logger, config });
```

The two external systems are ports, each an interface in `backend/src/ports.ts`:

- `FileStorage`: `put`, `signedUrl`, `read`, `remove`. The storage path format belongs to the adapter.
- `Sessions`: `handler` answers the auth provider's own requests under `/api/auth`, and `userOf(headers)` returns
  the user of the session the request's cookies carry, or null.

The production adapters are `backend/src/adapters/localFileStorage.ts`, which keeps files as `uploads/<uuid><ext>`
under `FILE_STORAGE_DIR` and refuses any path that leads out of it, and `backend/src/adapters/betterAuth.ts`, which
is Better Auth with the Prisma adapter and the Google provider. The test adapters (in-memory storage and fake sessions
that hand out cookies) are in `backend/test/adapters.ts`.

`fileUrls` (`lib/fileUrls.ts`) signs and verifies the links that open stored files: HMAC-SHA256 with
`FILE_URL_SECRET` over the storage path and the expiry, compared in constant time. The local adapter signs with it
and `GET /api/files/content?path=&exp=&sig=` (`routes/fileContent.ts`) verifies with it, then streams the file as
`application/pdf`, `inline`. That route is mounted before authentication: the signature is the authorization, so the
link works in a new tab. A bad, expired or unknown link gets a 404. `GET /api/files/:id/view` makes the signed URL
absolute against the API's public URL, `BETTER_AUTH_URL`: the site (through nginx's `/api`) in Compose and
production, the backend itself in development and e2e. Never against the request's Host, which nginx forwards without
the port.

`backend/src/index.ts` is the only place that wires production dependencies: Prisma, the adapters, `fileUrls`, the
logger and `config`. Outside production it also starts a server.

Other backend modules:

- `config/`: reads and validates the environment once. No other module reads `process.env`.
- `lib/logger.ts`: the only way backend code writes logs. Emails, tokens and session contents are never logged.
- `lib/prisma.ts`: the production Prisma client.
- `errors.ts`: `AppError`, a typed error with a code.
- `middleware/`: `auth.ts`, `validate.ts` (express-validator rules) and `errorHandler.ts`. The error handler turns
  `AppError`, body parser errors and multer errors into the error envelope: malformed JSON becomes 400
  `VALIDATION_FAILED` and an oversized JSON body 413 `PAYLOAD_TOO_LARGE`, not a 500. Anything else becomes a 500 with
  a generic message.

The app also applies `helmet`, CORS limited to `ALLOWED_ORIGINS`, `morgan` request logs through the logger, and a
rate limit of 100 requests per 15 minutes per IP. The rate limiter answers 429 in plain text, without the envelope;
the frontend maps it to its own `RATE_LIMITED` code (it is not one of the backend's error codes).

### Access module

`backend/src/access/` owns the rules for what a user may do with data rooms, Folders and Files.
`createDataRoomAccess(deps, userId)` returns the operations available to that user:

- **Ownership.** A Folder or File belongs to the user who owns its data room. A resource owned by someone else gets
  the same 404 as one that does not exist.
- **Names.** Names are trimmed. They must be unique among siblings, checked on create and on rename. Unique indexes
  in the database enforce this, so two concurrent requests cannot both succeed. A violation becomes 409 `CONFLICT`.
- **Contents.** One `contents` operation serves the data room root and every Folder: the level's Folders and Files
  plus a breadcrumb (`folderTree.ts`).
- **Uploads.** Files are PDF only, checked by both the declared type and the `%PDF-` signature, up to 4 MB
  (`uploads.ts`). If the database rejects the record after the content was stored, the stored object is removed.
- **Deletes.** Deleting a data room or Folder cascades in the database and removes the stored content of every File
  under it.

Routes (`backend/src/routes/`) only validate input and call the access module through `accessFor(req)`. `route()`
sends the result in the `{ success: true, data }` envelope; `undefined` becomes 204.

### Deployment

Three containers on a VPS (`docker-compose.yml` plus `docker-compose.prod.yml`): Postgres 17 (`db`, data in a named
volume, sized for a small server: 256 MB of shared buffers and a 1 GB memory limit), the backend, which runs
`src/index.ts` as a long-lived Express server and, once the database's health check passes, applies pending
migrations before it starts and keeps uploaded files in the `files` volume, and the frontend's nginx, which serves
the build and forwards `/api` to it. Only the base file publishes the database port, on `127.0.0.1`, for local
development. The server's shared Caddy terminates HTTPS in front of nginx, so the backend trusts two proxy hops.
nginx lets bodies up to 5 MB through; the file limit itself is 4 MB, enforced by the backend.

### Migrations

The schema changes only through Prisma migrations in `backend/prisma/migrations/`, starting from the `0_init`
baseline. `DATABASE_URL` is the one connection string, used by the app and by migrations alike; in Compose it is
built from the `POSTGRES_*` settings and points at the `db` service. CI applies every migration to a fresh Postgres
before the backend tests run. The README covers the one-time steps for databases created before migrations were
tracked.

## Frontend

```
src/
  data/        client data module: API client, read hooks, mutations, Items, upload rules
  pages/       Login, DataRooms (the list), DataRoomPage (one screen for the root and every Folder)
  components/  Layout (sidebar FileTree + actions provider), DataRoomActions, DataRoomView/*, dialogs, ui/*
  contexts/    AuthContext (Better Auth session + profile)
  lib/         Better Auth client, error messages, toast, formatting, screen paths
  hooks/       useDebounce (search input)
  types/       API data shapes
```

### Client data module

`frontend/src/data/` is the only code that knows about HTTP or the query cache, apart from the Better Auth client,
which calls its own endpoints.

- `api.ts`: the axios client. It sends the session cookie (also to another port, in development) and unwraps the
  envelope. It turns every failure into an `ApiError` with a code, including nginx's own 413 without an envelope, the
  plain-text 429 (as `RATE_LIMITED`), network errors and timeouts. It never notifies the user.
- `dataRoom.ts`: `useDataRoomContents(dataRoomId, folderId)` reads one level. `useDataRoomMutations(dataRoomId)`
  creates, renames, deletes and uploads. `openFile(fileId)` opens a File through a short-lived signed URL.
- `dataRooms.ts`: the list of data rooms, with create and delete.
- `session.ts`: loads the profile, and clears every cached response when the session ends.
- `optimistic.ts`: the shared optimistic-update pattern. It patches the cached queries the change affects (for a
  data room, every cached level), marks new Items as pending, and rolls back and shows exactly one toast on failure.
  When the change settles it refetches only what shows it: the level it happened in, the level whose Folder card
  counts it changed, every level whose breadcrumb shows a renamed Folder, and the data rooms list when a Folder was
  created or deleted (the list shows Folder counts).
- `items.ts`: turns Folders and Files into `Item`s (Folders first, then by name) and filters them for search.
- `uploads.ts`: the client copy of the upload rules (4 MB, PDF), checked before any request is sent.
- `queryKeys.ts`: the cache keys, used only inside `data/`. `queryClient.ts`: query defaults (retry only network,
  timeout and server errors, once).

A failed read becomes an error state with a retry button on the screen. A failed mutation becomes one toast built
from its error code (`lib/errorMessages.ts`).

### Screen and actions provider

`DataRoomPage` is one screen for the data room root and every Folder; the Folder id in the URL is optional. Grid,
list, search, breadcrumb and empty states are shared by every level.

`DataRoomActionsProvider` (`components/DataRoomActions.tsx`) is mounted by `Layout` around both the sidebar
`FileTree` and the screen. It holds the dialogs (create Folder, rename, upload, confirm delete) and exposes
`openItem`, `startCreateFolder`, `startUpload`, `renameItem` and `deleteItem`. The single `ItemMenu` calls these
actions wherever an Item appears: grid, list and tree, from its button or by right-click.

`AuthContext` takes the session from the Better Auth client's `useSession` (fetched at app start, and again when the
tab regains focus or another tab signs out) and loads the profile (`GET /api/auth/me`) through `data/session.ts` once
per signed-in user. `PrivateRoute` sends signed-out visitors to `/login`.

## Tests

Tests check observable behaviour through a module's public interface. Mocks are only used at the external seams:
file storage, sessions, and the network on the frontend. Prisma and Postgres are never mocked.

| Seam                 | What runs                                                                                                                                                                                                                                | Where                                                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Backend integration  | The app from `createApp` with real Postgres, in-memory storage (signing links like production) and fake sessions, driven over HTTP with supertest. Covers every access rule, the file content route and what reaches the auth endpoints. | `backend/test/*.integration.test.ts`                                           |
| Frontend integration | Whole screens with the real providers, memory router and data module. MSW intercepts HTTP.                                                                                                                                               | `frontend/src/__tests__/integration/*.integration.test.tsx`                    |
| E2E                  | Playwright in Chromium against the full local stack: embedded Postgres (CI: a service container), the backend with its production adapters (Better Auth, files in a temporary directory), the built app.                                 | `frontend/e2e/`                                                                |
| Unit                 | Pure modules: Item sorting and search, breadcrumb, upload rules, error mapping, config, file link signing, formatting; the local file storage adapter on a temporary directory; UI primitives only where they add behaviour.             | `backend/src/**/__tests__/`, `frontend/src/__tests__/{data,utils,components}/` |

Backend integration tests use `TEST_DATABASE_URL` when it is set (the CI service container, or `npm run db:test`).
Otherwise jest's global setup starts a throwaway embedded Postgres. Either way all migrations are applied first. E2E
works the same way with `E2E_DATABASE_URL`; without it Playwright starts `db:test` on a port of its own.

E2E signs in without any test-only code path. A helper writes the user and a session to the e2e database, as Better
Auth does after a Google sign-in, and saves the session cookie, signed with the backend's `BETTER_AUTH_SECRET` the
way Better Auth signs it, as Playwright storage state. Google OAuth is only checked up to the redirect.

### Coverage

Each package measures coverage in one jest run that executes both its unit and integration tests, so code exercised
by either suite counts. `npm run test:coverage` (root or package) runs it and fails when coverage drops below these
thresholds:

| Scope                                                   | Lines | Branches |
| ------------------------------------------------------- | ----- | -------- |
| `backend/src/access/` (access module)                   | 90%   | 90%      |
| `frontend/src/data/` (client data module)               | 90%   | 90%      |
| the rest of `backend/src/`, the rest of `frontend/src/` | 80%   | —        |

The thresholds live in `backend/jest.coverage.config.js` and in the `jest` block of `frontend/package.json`. Test
helpers are not counted. E2E does not contribute to coverage.

## CI

`.github/workflows/ci.yml` runs on every pull request and every push to `main`. A new push cancels the outdated run
for the same ref, and the token is read-only.

1. **Lint, format, typecheck, dead code**: `npm run lint`, `format:check`, `typecheck`, `deadcode` (knip).
2. **Backend unit + integration**: a Postgres service container, `prisma migrate deploy`, then the coverage run.
3. **Frontend unit + integration**: the coverage run.
4. **E2E**: runs after the first three jobs pass. A Postgres service container, then `npm run test:e2e`. If it fails, it
   uploads the Playwright report, traces and screenshots.
5. **Build**: both packages.

Jobs 2 and 3 upload their coverage reports (`lcov` and a summary) as artifacts, whether they pass or fail.

Locally, a husky pre-commit hook runs gitleaks on the staged changes, then ESLint and Prettier through lint-staged.
The pre-push hook runs `typecheck` and `test:unit`.
