import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { BACKEND_URL, BETTER_AUTH_SECRET, DATABASE_URL } from './stack';

export interface TestUser {
  email: string;
  name: string;
  /** Playwright storage state of a browser in which this user is signed in. */
  storageState: string;
}

const userNamed = (name: string): TestUser => ({
  email: `e2e-${name}@example.com`,
  name: `E2E ${name}`,
  storageState: path.join(__dirname, '../.auth', `${name}.json`),
});

/** Owns every data room the scenarios create. */
export const owner = userNamed('owner');
/** A second user who must not see or open the owner's resources. */
export const outsider = userNamed('outsider');

/** A user nobody has signed in as yet, so the app has no account for them. */
export const freshUser = (): TestUser => userNamed(`fresh-${randomUUID()}`);

/** Better Auth's session cookie over http; over https its name has the `__Secure-` prefix. */
const SESSION_COOKIE = 'better-auth.session_token';
/** Better Auth's default session lifetime. */
const SESSION_DAYS = 7;

async function inDatabase<T>(run: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    return await run(db);
  } finally {
    await db.end();
  }
}

/**
 * Signs the token the way Better Auth (better-call's signCookieValue) does: `<token>.<base64 HMAC-SHA256 of the token>`,
 * URL-encoded.
 */
const signedCookieValue = (token: string) =>
  encodeURIComponent(
    `${token}.${createHmac('sha256', BETTER_AUTH_SECRET).update(token).digest('base64')}`,
  );

/**
 * Leaves the database as Better Auth does after a Google sign-in: the user (created on their first sign-in, kept
 * afterwards) and a new session. Returns the session cookie, signed with the backend's secret.
 */
async function signIn({ email, name }: TestUser) {
  const token = randomBytes(24).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await inDatabase(async (db) => {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO users (id, email, name, email_verified, updated_at) VALUES ($1, $2, $3, true, now())
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
       RETURNING id`,
      [randomUUID(), email, name],
    );
    await db.query(
      `INSERT INTO sessions (id, token, user_id, expires_at, updated_at) VALUES ($1, $2, $3, $4, now())`,
      [randomUUID(), token, rows[0].id, expires],
    );
  });
  return { name: SESSION_COOKIE, value: signedCookieValue(token), expires };
}

/** Signs the user in and returns the `Cookie` header that carries their session, for API requests. */
export async function sessionCookie(user: TestUser): Promise<string> {
  const { name, value } = await signIn(user);
  return `${name}=${value}`;
}

/**
 * Signs the user in and saves a storage state in which the browser holds their session cookie, as if they had just
 * come back from Google. Returns the `Cookie` header of the same session.
 */
export async function saveStorageState(user: TestUser): Promise<string> {
  const { name, value, expires } = await signIn(user);
  // The attributes Better Auth sets over http. The frontend's and the backend's ports share the cookie.
  const cookie = {
    name,
    value,
    domain: new URL(BACKEND_URL).hostname,
    path: '/',
    expires: Math.floor(expires.getTime() / 1000),
    httpOnly: true,
    secure: false,
    sameSite: 'Lax',
  };
  await mkdir(path.dirname(user.storageState), { recursive: true });
  await writeFile(user.storageState, JSON.stringify({ cookies: [cookie], origins: [] }, null, 2));
  return `${name}=${value}`;
}
