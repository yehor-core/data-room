import type { Readable } from 'node:stream';

/** Where file content lives. The path format is the adapter's business: callers keep the path put() returns. */
export interface FileStorage {
  put(object: { name: string; content: Buffer; contentType: string }): Promise<string>;
  /** A URL anyone holding it can read the object at until it expires. It may be relative to the API's origin. */
  signedUrl(path: string, expiresInSeconds: number): Promise<string>;
  /** The object's content, or null when there is no object at `path`. */
  read(path: string): Promise<Readable | null>;
  remove(paths: string[]): Promise<void>;
}

export interface Identity {
  email: string;
  name: string | null;
}

export interface TokenVerifier {
  /** The identity the token was issued to, or null when the token is not valid. */
  verify(token: string): Promise<Identity | null>;
}
