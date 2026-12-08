import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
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

/** The signed-in user, as the session names them. The account exists from the moment they first sign in. */
export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Sessions {
  /**
   * Answers the auth provider's own requests under /api/auth: the Google sign-in and its callback, the session and
   * sign-out. It reads the request body itself.
   */
  handler(req: IncomingMessage, res: ServerResponse): Promise<void>;
  /** The user whose session the request's cookies carry, or null when there is no valid session. */
  userOf(headers: IncomingHttpHeaders): Promise<SessionUser | null>;
}
