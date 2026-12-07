# Data Room

Store PDF files in data rooms with nested Folders. Sign-in is through Google (Supabase Auth).

For the stack, the module structure, the test strategy and CI, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Getting started

Prerequisites: Node.js 24 (see `.nvmrc`) with npm, Docker with the Compose plugin for the local database, and a
Supabase project (Auth) for local development against real services. Running the tests needs neither Docker nor a
Supabase project.

1. Install the dependencies of the root, `backend/` and `frontend/`. Each has its own lockfile.

   ```bash
   npm run install:all
   ```

   Installing the root also installs the git hooks. The pre-commit hook needs
   [gitleaks](https://github.com/gitleaks/gitleaks#installing) on your `PATH`.

2. Create the environment files from the examples, then fill in the Supabase values from your project's settings.

   ```bash
   cp backend/env.example backend/.env
   cp frontend/env.example frontend/.env.local
   ```

   - `backend/.env`: `DATABASE_URL` already points at the `db` service of `docker-compose.yml` on
     `localhost:5432`. Also set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGINS` (the frontend's
     origin) and `FILE_URL_SECRET` (`openssl rand -hex 32`). Uploaded files are kept in `backend/.data/`
     (gitignored) unless `FILE_STORAGE_DIR` names another directory.
   - `frontend/.env.local`: `REACT_APP_API_URL` (the backend URL ending in `/api`), `REACT_APP_SUPABASE_URL` and
     `REACT_APP_SUPABASE_ANON_KEY`.

3. Start Postgres (postgres:17, data in the `db-data` volume) and apply the migrations to it. If the database was
   created before migrations were tracked, see [Existing databases](#existing-databases) first.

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

The e2e tests run in Chromium against a full local stack. The local Supabase stack (Postgres and Auth, from
`supabase/config.toml`) runs on ports 54321–54322. The backend runs with its production adapters on port 3101 and
keeps uploads in `data-room-e2e-files` in the system temp directory, and the frontend production build is served on
port 3100. No cloud credentials are needed.

Prerequisites: the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) on your
`PATH` (it starts the stack in Docker), and Chromium for Playwright:

```bash
cd frontend && npx playwright install chromium
```

Then:

```bash
npm run test:e2e
```

This starts local Supabase, builds and starts the backend and the frontend, and runs the specs in `frontend/e2e/`.
Stop the stack with `supabase stop`. The HTML report is written to `frontend/playwright-report/`.

## Deployment

The app runs on a VPS with Docker Compose: `docker-compose.yml` plus `docker-compose.prod.yml`. Postgres runs in the
`db` container with its data in the named volume `db-data`; it is not published outside the compose network.
Uploaded files are in the named volume `files`, mounted in the backend container. Auth stays in the Supabase project.
There are no backups of the database or the files. The frontend container (nginx) serves the build and forwards
`/api` to the backend container, so the site and the API share one origin. HTTPS comes from the server's shared Caddy
(the one from competitor-pulse, `deploy/proxy/` there, `/opt/proxy` on the server): it owns ports 80 and 443 and
reaches this project over the external Docker network `proxy` by the alias `data-room`. This project publishes no
ports.

1. **Server.** Docker Engine with the Compose plugin 2.24 or newer (the override uses `!override`), and the shared
   proxy running, because it creates the `proxy` network.
2. **DNS.** `A dataroom.yehor-core.de` pointing at the server.
3. **Proxy.** Add the site block from [`deploy/Caddyfile.snippet`](deploy/Caddyfile.snippet) to the proxy's
   `Caddyfile`, then reload it in its directory: `docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile`.
   Caddy requests the certificate on the first request to the hostname.
4. **Code.** `git clone <repository url> data-room && cd data-room`.
5. **Settings.** `cp env.example .env`, set `POSTGRES_PASSWORD` (URL-safe, for example `openssl rand -hex 32`) and
   `FILE_URL_SECRET` (`openssl rand -hex 32`), and fill in the Supabase project's values. The production override
   refuses to start while one is missing. Postgres reads the credentials only when it creates the `db-data` volume.
   The frontend's values are built into the bundle, so a change to `SITE_URL`, `SUPABASE_URL` or `SUPABASE_ANON_KEY`
   needs a rebuild (step 6).
6. **Start.** `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`. The backend waits for
   the database's health check, then applies pending migrations at every start, before it listens.
7. **Supabase Auth.** In the Supabase dashboard, Authentication → URL Configuration: set the Site URL to `SITE_URL`
   and add it to the redirect URLs, or Google sign-in returns to the old address.
8. **Check.** `https://dataroom.yehor-core.de/api/health`, then sign in. Logs:
   `docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f`.
9. **Update.** `git pull` and repeat step 6.

Locally, `docker compose up --build` runs the same images on <http://localhost:8080> with its own Postgres (published
on `127.0.0.1:5432`), its own `files` volume and the Supabase project in `.env`.

The upload limit is 4 MB; nginx lets bodies up to 5 MB through so that the backend answers an oversized upload with
its own error. The backend trusts two proxy hops (Caddy and nginx) for the client IP that rate limiting counts.

### Existing databases

- **Database created with `prisma db push`** (before migrations were tracked): mark the baseline as applied once,
  then deploy the remaining migrations.

  ```bash
  cd backend
  npx prisma migrate resolve --applied 0_init
  npm run db:migrate
  ```

- **Duplicate names**: migration `20261119120000_unique_names` adds unique name indexes. First it checks for data
  rooms, Folders and Files that share a name with a sibling. If there are any, it stops, applies nothing and lists
  them in the error detail. Rename or delete the duplicates, then mark the failed migration as rolled back and deploy
  again:

  ```bash
  cd backend
  npx prisma migrate resolve --rolled-back 20261119120000_unique_names
  npm run db:migrate
  ```
