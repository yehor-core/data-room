import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

// DATABASE_URL is read by Prisma itself, not through this module, but the app can't start without it.
const required = [
  'DATABASE_URL',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'FILE_URL_SECRET',
  'ALLOWED_ORIGINS',
] as const;

// Anyone who knows the secret can sign a link to any stored file.
const MIN_SECRET_LENGTH = 32;

// backend/.data, from both src/config and dist/config, so `npm run dev` keeps files out of the source tree.
const DEFAULT_FILE_STORAGE_DIR = path.resolve(__dirname, '../../.data');

/** Validates the environment once and returns it parsed. Every module reads its settings from here. */
export function loadConfig(env: NodeJS.ProcessEnv) {
  const missing = required.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  if (env.FILE_URL_SECRET!.length < MIN_SECRET_LENGTH) {
    throw new Error(`FILE_URL_SECRET must be at least ${MIN_SECRET_LENGTH} characters long`);
  }

  return {
    supabaseUrl: env.SUPABASE_URL!,
    supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY!,
    fileUrlSecret: env.FILE_URL_SECRET!,
    fileStorageDir: env.FILE_STORAGE_DIR || DEFAULT_FILE_STORAGE_DIR,
    allowedOrigins: env.ALLOWED_ORIGINS!.split(',').map((origin) => origin.trim()),
    port: Number(env.PORT ?? 3001),
    nodeEnv: env.NODE_ENV ?? 'development',
  };
}

export const config = loadConfig(process.env);
