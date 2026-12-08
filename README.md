# Data Room

Store PDF files in data rooms with nested Folders. Sign-in is with Google, through Better Auth in the backend.

For the stack, the module structure, the test strategy and CI, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Getting started

Prerequisites: Node.js 24 (see `.nvmrc`) with npm, Docker with the Compose plugin for the local database, and a
Google OAuth client (see [Google sign-in](#google-sign-in)) to sign in during local development. Running the tests
needs neither.

1. Install the dependencies of the root, `backend/` and `frontend/`. Each has its own lockfile.

   ```bash
   npm run install:all
   ```

   Installing the root also installs the git hooks. The pre-commit hook needs
   [gitleaks](https://github.com/gitleaks/gitleaks#installing) on your `PATH`.

2. Create the environment files from the examples, then fill in the secrets and the Google OAuth client.

   ```bash
   cp backend/env.example backend/.env
   cp frontend/env.example frontend/.env.local
   ```

   - `backend/.env`: `DATABASE_URL` already points at the `db` service of `docker-compose.yml` on
     `localhost:5432`. Set `BETTER_AUTH_SECRET` and `FILE_URL_SECRET` (`openssl rand -hex 32` each),
     `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and `ALLOWED_ORIGINS` (the frontend's origin).
     `BETTER_AUTH_URL` is the backend's own address, `http://localhost:3001`: Google returns to
     `http://localhost:3001/api/auth/callback/google`, so add that redirect URI to the OAuth client too. Uploaded
     files are kept in `backend/.data/` (gitignored) unless `FILE_STORAGE_DIR` names another directory.
   - `frontend/.env.local`: `REACT_APP_API_URL` (the backend URL ending in `/api`).

3. Start Postgres (postgres:17, data in the `db-data` volume) and apply the migrations to it.

   ```bash
   docker compose up -d db
   npm run db:migrate
   ```

4. Start the backend (port 3001) and the frontend (port 3000).

   ```bash
   npm run dev
   ```

## Scripts

Run these from the repository root.

| Script                     | What it does                                                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`              | Starts the backend and the frontend dev servers (`dev:backend`, `dev:frontend` start one each).                                                         |
| `npm run build`            | Builds both packages.                                                                                                                                   |
| `npm run install:all`      | Installs the dependencies of all three install roots.                                                                                                   |
| `npm run lint`             | ESLint over the whole repository, no warnings allowed.                                                                                                  |
| `npm run format`           | Formats everything with Prettier. `format:check` only checks.                                                                                           |
| `npm run typecheck`        | TypeScript checks of both packages.                                                                                                                     |
| `npm run deadcode`         | knip: unused files, exports and dependencies in all three install roots.                                                                                |
| `npm run test:unit`        | Unit tests of both packages.                                                                                                                            |
| `npm run test:integration` | Integration tests of both packages: backend over HTTP against real Postgres, frontend screens over MSW.                                                 |
| `npm run test:coverage`    | Unit and integration tests of both packages in one coverage run per package. Fails below the thresholds in [ARCHITECTURE.md](ARCHITECTURE.md#coverage). |
| `npm run test:e2e`         | Playwright against the full local stack. See [End-to-end tests](#end-to-end-tests).                                                                     |
| `npm run db:test`          | Starts a local Postgres for the backend integration tests. See [Test database](#test-database).                                                         |
| `npm run db:generate`      | Regenerates the Prisma client after a change to `backend/prisma/schema.prisma`.                                                                         |
| `npm run db:migrate`       | Applies the existing migrations only (`prisma migrate deploy`, as CI does) to the database in `backend/.env`.                                           |
| `npm run db:migrate:dev`   | Creates a new migration from schema changes and applies it (`prisma migrate dev`) to the database in `backend/.env`. For development only.              |
| `npm run db:studio`        | Opens Prisma Studio.                                                                                                                                    |

The same two scripts exist in `backend/` with the same meaning.

## Tests

### Test database

The backend integration tests need Postgres. You do not need to install or start anything: when `TEST_DATABASE_URL`
is not set, the tests start a throwaway embedded Postgres and apply all migrations to it.

To keep one database running between test runs, start it in another terminal and export the URL it prints:

```bash
npm run db:test   # Postgres on port 54329 (TEST_DB_PORT changes it), all migrations applied
export TEST_DATABASE_URL=postgresql://...   # the URL printed by db:test
npm run test:integration
```

### End-to-end tests

The e2e tests run in Chromium against a full local stack. Playwright starts a throwaway embedded Postgres (the
backend's `db:test` on port 54339, all migrations applied), the backend with its production adapters on port 3101
(Better Auth sessions in that database, uploads in `data-room-e2e-files` in the system temp directory), and the
frontend production build on port 3100, each once the one before it is ready. Neither Docker nor cloud credentials are
needed. `E2E_DATABASE_URL` points the run at another Postgres instead, to which the backend applies the migrations;
CI uses it for its service container.

Prerequisite: Chromium for Playwright.

```bash
cd frontend && npx playwright install chromium
```

Then:

```bash
npm run test:e2e
```

This builds and starts the stack, runs the specs in `frontend/e2e/`, and stops the stack again, database included.
The HTML report is written to `frontend/playwright-report/`.

## Deployment

The app runs on a VPS with Docker Compose: `docker-compose.yml` plus `docker-compose.prod.yml`. Postgres runs in the
`db` container with its data in the named volume `db-data`; it is not published outside the compose network. Uploaded
files are in the named volume `files`, mounted in the backend container. Sign-in is Google through Better Auth in the
backend; users and sessions are in the database. There are no backups of the database or the files. The frontend
container (nginx) serves the build and forwards `/api` to the backend container, so the site and the API share one
origin. HTTPS comes from the server's shared Caddy (the one from competitor-pulse, `deploy/proxy/` there, `/opt/proxy`
on the server): it owns ports 80 and 443 and reaches this project over the external Docker network `proxy` by the alias
`data-room`. This project publishes no ports.

1. **Server.** Docker Engine with the Compose plugin 2.24 or newer (the override uses `!override`), and the shared
   proxy running, because it creates the `proxy` network.
2. **DNS.** `A dataroom.yehor-core.de` pointing at the server.
3. **Proxy.** Add the site block from [`deploy/Caddyfile.snippet`](deploy/Caddyfile.snippet) to the proxy's
   `Caddyfile`, then reload it in its directory: `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`.
   Caddy requests the certificate on the first request to the hostname.
4. **Code.** `git clone <repository url> data-room && cd data-room`.
5. **Google sign-in.** An OAuth client with the redirect URI
   `https://dataroom.yehor-core.de/api/auth/callback/google`; see [Google sign-in](#google-sign-in).
6. **Settings.** `cp env.example .env`, set `POSTGRES_PASSWORD` (URL-safe, for example `openssl rand -hex 32`),
   `FILE_URL_SECRET` and `BETTER_AUTH_SECRET` (`openssl rand -hex 32` each), and the OAuth client's
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The production override refuses to start while one is missing.
   Postgres reads the credentials only when it creates the `db-data` volume. `SITE_URL` is built into the frontend
   bundle, so changing it needs a rebuild (step 7); Google must then know the new redirect URI as well.
7. **Start.** `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`. The backend waits for
   the database's health check, then applies pending migrations at every start, before it listens.
8. **Check.** `https://dataroom.yehor-core.de/api/health`, then sign in. Logs:
   `docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f`.
9. **Update.** `git pull` and repeat step 7.

Locally, `docker compose up --build` runs the same images on <http://localhost:8080> with its own Postgres (published
on `127.0.0.1:5432`), its own `files` volume and the Google OAuth client in `.env`. It reads the rest of `.env` too:
set `SITE_URL="http://localhost:8080"` there (or leave it out, which is the default), otherwise sign-in returns to the
production site and the backend refuses the local origin.

### Google sign-in

Sign-in needs an OAuth client in the [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
APIs & Services → Credentials → Create credentials → OAuth client ID, of type Web application (the OAuth consent
screen must be set up first). Its client ID and secret are `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Google only
returns to the redirect URIs listed under Authorized redirect URIs, one per place the app runs:

- `https://dataroom.yehor-core.de/api/auth/callback/google`: production.
- `http://localhost:8080/api/auth/callback/google`: `docker compose up` on this machine.
- `http://localhost:3001/api/auth/callback/google`: `npm run dev` (the backend's own address, `BETTER_AUTH_URL`).

Better Auth creates the user, with their Google account, the first time they sign in. The session is an httpOnly
cookie signed with `BETTER_AUTH_SECRET`; changing the secret signs everyone out.

The upload limit is 4 MB; nginx lets bodies up to 5 MB through so that the backend answers an oversized upload with
its own error. The backend trusts two proxy hops (Caddy and nginx) for the client IP that rate limiting counts.
