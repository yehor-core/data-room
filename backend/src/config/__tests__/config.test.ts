import path from 'node:path';
import { loadConfig } from '..';

const env = {
  DATABASE_URL: 'postgresql://localhost/db',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role',
  FILE_URL_SECRET: 'f'.repeat(32),
  ALLOWED_ORIGINS: 'http://localhost:3000, https://app.example.com',
};

describe('loadConfig', () => {
  it('parses the environment', () => {
    expect(
      loadConfig({
        ...env,
        PORT: '4000',
        NODE_ENV: 'production',
        FILE_STORAGE_DIR: '/app/data',
      }),
    ).toEqual({
      supabaseUrl: 'https://project.supabase.co',
      supabaseServiceRoleKey: 'service-role',
      fileUrlSecret: 'f'.repeat(32),
      fileStorageDir: '/app/data',
      allowedOrigins: ['http://localhost:3000', 'https://app.example.com'],
      port: 4000,
      nodeEnv: 'production',
    });
  });

  it('defaults the port and environment', () => {
    expect(loadConfig(env)).toMatchObject({ port: 3001, nodeEnv: 'development' });
  });

  it('keeps files in backend/.data by default', () => {
    expect(loadConfig(env).fileStorageDir).toBe(path.resolve(__dirname, '../../../.data'));
  });

  it('rejects a file URL secret shorter than 32 characters', () => {
    expect(() => loadConfig({ ...env, FILE_URL_SECRET: 'f'.repeat(31) })).toThrow(
      'FILE_URL_SECRET must be at least 32 characters long',
    );
  });

  it('names every missing variable in one error', () => {
    const { DATABASE_URL: _db, ALLOWED_ORIGINS: _origins, ...rest } = env;

    expect(() => loadConfig(rest)).toThrow(
      'Missing required environment variables: DATABASE_URL, ALLOWED_ORIGINS',
    );
  });

  it('does not require the Supabase anon key', () => {
    expect(() => loadConfig(env)).not.toThrow();
  });
});
