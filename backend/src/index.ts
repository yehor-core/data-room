import { createSupabaseAdapters } from './adapters/supabase';
import { createApp } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import prisma from './lib/prisma';

const app = createApp({
  db: prisma,
  ...createSupabaseAdapters({
    url: config.supabaseUrl,
    serviceRoleKey: config.supabaseServiceRoleKey,
  }),
  logger,
  config,
});

app.listen(config.port, () =>
  logger.info(`Server running on port ${config.port} (${config.nodeEnv})`),
);
