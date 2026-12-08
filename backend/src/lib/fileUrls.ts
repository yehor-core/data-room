import { createHmac, timingSafeEqual } from 'node:crypto';

/** Where the app serves stored files to whoever holds a signed URL. Mounted outside session authentication. */
export const FILE_CONTENT_ROUTE = '/api/files/content';

/** Signed, expiring links to stored files. The signature is the authorization: the link works without a session. */
export interface FileUrls {
  /** A URL relative to the API's origin that serves the object at `path` for `expiresInSeconds`. */
  sign(path: string, expiresInSeconds: number): string;
  /** The storage path the query was signed for, or null when it is unsigned, tampered with or expired. */
  verify(query: Record<string, unknown>): string | null;
}

/** Signs with HMAC-SHA256 over the path and the expiry, so neither can be changed without the secret. */
export function createFileUrls(secret: string, now: () => number = Date.now): FileUrls {
  const signature = (path: string, exp: string) =>
    createHmac('sha256', secret).update(`${path}\n${exp}`).digest('base64url');

  return {
    sign(path, expiresInSeconds) {
      const exp = String(Math.floor(now() / 1000) + expiresInSeconds);
      return `${FILE_CONTENT_ROUTE}?${new URLSearchParams({ path, exp, sig: signature(path, exp) })}`;
    },

    verify({ path, exp, sig }) {
      if (typeof path !== 'string' || typeof exp !== 'string' || typeof sig !== 'string')
        return null;
      if (!/^\d+$/.test(exp) || Number(exp) * 1000 <= now()) return null;
      const expected = Buffer.from(signature(path, exp));
      const given = Buffer.from(sig);
      return given.length === expected.length && timingSafeEqual(given, expected) ? path : null;
    },
  };
}
