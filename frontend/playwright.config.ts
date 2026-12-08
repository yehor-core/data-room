import { defineConfig, devices } from '@playwright/test';
import {
  BACKEND_URL,
  BETTER_AUTH_SECRET,
  DATABASE_URL,
  E2E_DB_PORT,
  FILE_STORAGE_DIR,
  FILE_URL_SECRET,
  FRONTEND_URL,
  OWN_DATABASE,
} from './e2e/support/stack';

// The full stack: Postgres (support/stack.ts), the backend with its production adapters (Better Auth sessions in that
// database, files in a temporary directory), and the production build of the frontend. Each server starts once the one
// before it is ready.

const CI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: CI ? 2 : undefined,
  reporter: CI
    ? [['github'], ['list'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: FRONTEND_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
  webServer: [
    // Ready once every migration is applied; stopped with SIGTERM so that it removes its data directory.
    ...(OWN_DATABASE
      ? [
          {
            name: 'database',
            cwd: '../backend',
            command: 'npm run db:test',
            // An exported TEST_DATABASE_URL would make db:test reuse that server instead of starting its own.
            env: { TEST_DB_PORT: String(E2E_DB_PORT), TEST_DATABASE_URL: '' },
            wait: { stdout: /Test database is ready/ },
            gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 10_000 },
            timeout: 120_000,
          },
        ]
      : []),
    {
      name: 'backend',
      cwd: '../backend',
      command: 'npm run build && npm run db:migrate && npm start',
      url: `${BACKEND_URL}/api/health`,
      env: {
        NODE_ENV: 'test',
        PORT: new URL(BACKEND_URL).port,
        DATABASE_URL,
        BETTER_AUTH_SECRET,
        BETTER_AUTH_URL: BACKEND_URL,
        // Sign-in stops at Google's door (sign-in.spec.ts), so the client is never checked.
        GOOGLE_CLIENT_ID: 'e2e-google-client-id',
        GOOGLE_CLIENT_SECRET: 'e2e-google-client-secret',
        FILE_URL_SECRET,
        FILE_STORAGE_DIR,
        ALLOWED_ORIGINS: FRONTEND_URL,
      },
      reuseExistingServer: !CI,
      timeout: 180_000,
    },
    {
      name: 'frontend',
      command: `npm run build && npm run e2e:serve -- --listen ${new URL(FRONTEND_URL).port}`,
      url: FRONTEND_URL,
      env: {
        BUILD_PATH: 'e2e/build',
        REACT_APP_API_URL: `${BACKEND_URL}/api`,
        REACT_APP_SITE_URL: FRONTEND_URL,
      },
      reuseExistingServer: !CI,
      timeout: 300_000,
    },
  ],
});
