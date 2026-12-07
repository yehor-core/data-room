import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

// DATABASE_URL is read by Prisma itself, not through this module, but the app can't start without it.
const required = [
  'DATABASE_URL',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'FILE_URL_SECRET',
  'ALLOWED_ORIGINS',
] as const;

// Anyone who knows one of the secrets can sign a session cookie or a link to any stored file.
const MIN_SECRET_LENGTH = 32;
const secrets = ['BETTER_AUTH_SECRET', 'FILE_URL_SECRET'] as const;

// backend/.data, from both src/config and dist/config, so `npm run dev` keeps files out of the source tree.
const DEFAULT_FILE_STORAGE_DIR = path.resolve(__dirname, '../../.data');

/** Validates the environment once and returns it parsed. Every module reads its settings from here. */
export function loadConfig(env: NodeJS.ProcessEnv) {
  const missing = required.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  for (const name of secrets) {
    if (env[name]!.length < MIN_SECRET_LENGTH) {
      throw new Error(`${name} must be at least ${MIN_SECRET_LENGTH} characters long`);
    }
  }

  return {
    betterAuthSecret: env.BETTER_AUTH_SECRET!,
    betterAuthUrl: env.BETTER_AUTH_URL!,
    googleClientId: env.GOOGLE_CLIENT_ID!,
    googleClientSecret: env.GOOGLE_CLIENT_SECRET!,
    fileUrlSecret: env.FILE_URL_SECRET!,
    fileStorageDir: env.FILE_STORAGE_DIR || DEFAULT_FILE_STORAGE_DIR,
    allowedOrigins: env.ALLOWED_ORIGINS!.split(',').map((origin) => origin.trim()),
    port: Number(env.PORT ?? 3001),
    nodeEnv: env.NODE_ENV ?? 'development',
  };
}

export const config = loadConfig(process.env);
