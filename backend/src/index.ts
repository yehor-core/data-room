import { createBetterAuthSessions } from './adapters/betterAuth';
import { createLocalFileStorage } from './adapters/localFileStorage';
import { createApp } from './app';
import { config } from './config';
import { createFileUrls } from './lib/fileUrls';
import { logger } from './lib/logger';
import prisma from './lib/prisma';

const fileUrls = createFileUrls(config.fileUrlSecret);

const app = createApp({
  db: prisma,
  storage: createLocalFileStorage({ directory: config.fileStorageDir, fileUrls }),
  fileUrls,
  sessions: createBetterAuthSessions({
    db: prisma,
    logger,
    secret: config.betterAuthSecret,
    baseURL: config.betterAuthUrl,
    trustedOrigins: config.allowedOrigins,
    google: { clientId: config.googleClientId, clientSecret: config.googleClientSecret },
  }),
  logger,
  // BETTER_AUTH_URL is where browsers reach the API: the site through nginx, or the backend itself in development.
  config: { allowedOrigins: config.allowedOrigins, publicUrl: config.betterAuthUrl },
});

app.listen(config.port, () =>
  logger.info(`Server running on port ${config.port} (${config.nodeEnv})`),
);
