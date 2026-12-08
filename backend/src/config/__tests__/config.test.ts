import path from 'node:path';
import { loadConfig } from '..';

const env = {
  DATABASE_URL: 'postgresql://localhost/db',
  BETTER_AUTH_SECRET: 'a'.repeat(32),
  BETTER_AUTH_URL: 'https://app.example.com',
  GOOGLE_CLIENT_ID: 'google-client-id',
  GOOGLE_CLIENT_SECRET: 'google-client-secret',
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
      betterAuthSecret: 'a'.repeat(32),
      betterAuthUrl: 'https://app.example.com',
      googleClientId: 'google-client-id',
      googleClientSecret: 'google-client-secret',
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

  it.each(['BETTER_AUTH_SECRET', 'FILE_URL_SECRET'])(
    'rejects a %s shorter than 32 characters',
    (name) => {
      expect(() => loadConfig({ ...env, [name]: 's'.repeat(31) })).toThrow(
        `${name} must be at least 32 characters long`,
      );
    },
  );

  it('names every missing variable in one error', () => {
    const { DATABASE_URL: _db, ALLOWED_ORIGINS: _origins, ...rest } = env;

    expect(() => loadConfig(rest)).toThrow(
      'Missing required environment variables: DATABASE_URL, ALLOWED_ORIGINS',
    );
  });
});
