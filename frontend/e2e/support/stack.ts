import { tmpdir } from 'node:os';
import path from 'node:path';

/** Where the app under test is served. The backend allows the frontend URL as an origin and a sign-in return URL. */
export const FRONTEND_URL = 'http://localhost:3100';
export const BACKEND_URL = 'http://localhost:3101';

/**
 * The e2e database. Locally Playwright starts a throwaway embedded Postgres for each run (the backend's `db:test`, on
 * its own port so that it never meets the integration tests' one); `E2E_DATABASE_URL` points the run at another server
 * instead (CI's service container), to which the backend applies the migrations.
 */
export const E2E_DB_PORT = 54339;
export const OWN_DATABASE = !process.env.E2E_DATABASE_URL;
export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ||
  `postgresql://postgres:postgres@127.0.0.1:${E2E_DB_PORT}/data_room_test`;

/** Where the backend's local file storage adapter keeps uploads during the e2e run. */
export const FILE_STORAGE_DIR = path.join(tmpdir(), 'data-room-e2e-files');

/** Signs the backend's file links; any value of 32 characters will do outside production. */
export const FILE_URL_SECRET = 'e2e-file-url-secret-of-32-chars!';

/** Signs the session cookies: the backend's and the ones the test users get (support/users.ts). */
export const BETTER_AUTH_SECRET = 'e2e-better-auth-secret-of-32-ch!';
