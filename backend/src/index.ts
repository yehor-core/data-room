import { createLocalFileStorage } from './adapters/localFileStorage';
import { createSupabaseTokenVerifier } from './adapters/supabase';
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
  tokenVerifier: createSupabaseTokenVerifier({
    url: config.supabaseUrl,
    serviceRoleKey: config.supabaseServiceRoleKey,
  }),
  logger,
  config,
});

app.listen(config.port, () =>
  logger.info(`Server running on port ${config.port} (${config.nodeEnv})`),
);
