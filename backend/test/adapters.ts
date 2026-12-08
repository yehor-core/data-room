import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { inspect } from 'node:util';
import type { PrismaClient } from '@prisma/client';
import type { FileUrls } from '../src/lib/fileUrls';
import type { Logger } from '../src/lib/logger';
import type { FileStorage, SessionUser, Sessions } from '../src/ports';

interface StoredObject {
  content: Buffer;
  contentType: string;
}

/** Signs its URLs with the app's own signer, like the local filesystem adapter, so they can be followed. */
export class InMemoryStorage implements FileStorage {
  constructor(private readonly fileUrls: FileUrls) {}

  readonly objects = new Map<string, StoredObject>();
  /** Runs inside put() before the object is stored, so a test can hold an upload mid-flight. */
  beforePut?: () => Promise<void>;
  failRemove = false;

  async put({ content, contentType }: { name: string; content: Buffer; contentType: string }) {
    await this.beforePut?.();
    const path = `objects/${randomUUID()}`;
    this.objects.set(path, { content, contentType });
    return path;
  }

  async signedUrl(path: string, expiresInSeconds: number) {
    if (!this.objects.has(path)) throw new Error(`No object at ${path}`);
    return this.fileUrls.sign(path, expiresInSeconds);
  }

  async read(path: string) {
    const object = this.objects.get(path);
    return object ? Readable.from([object.content]) : null;
  }

  async remove(paths: string[]) {
    if (this.failRemove) throw new Error('Storage is unavailable');
    for (const path of paths) this.objects.delete(path);
  }

  /** The stored object a signed URL from this adapter points at. */
  objectAt(url: string) {
    return this.objects.get(new URL(url).searchParams.get('path') ?? '');
  }
}

const SESSION_COOKIE = 'fake.session';

/**
 * Sessions the test hands out itself, one cookie each. Better Auth creates the user when they sign in; the fake
 * creates them the first time their session is read, so a test can sign a user in without awaiting anything.
 */
export class FakeSessions implements Sessions {
  private readonly identities = new Map<string, { email: string; name: string | null }>();
  calls = 0;
  /** The auth provider's own requests the handler answered, with the body it read. */
  readonly handled: { method?: string; url?: string; body: string }[] = [];

  constructor(private readonly db: PrismaClient) {}

  /** Signs a user in and returns the Cookie header their browser would send. */
  signIn(identity: { email: string; name: string | null }) {
    const token = randomUUID();
    this.identities.set(token, identity);
    return `${SESSION_COOKIE}=${token}`;
  }

  async handler(req: IncomingMessage, res: ServerResponse) {
    this.handled.push({ method: req.method, url: req.url, body: await text(req) });
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"handledBy":"auth provider"}');
  }

  async userOf(headers: IncomingHttpHeaders): Promise<SessionUser | null> {
    this.calls += 1;
    const token = new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]*)`).exec(headers.cookie ?? '')?.[1];
    const identity = token ? this.identities.get(token) : undefined;
    if (!identity) return null;
    return this.db.user.upsert({
      where: { email: identity.email },
      update: {},
      create: identity,
      select: { id: true, email: true, name: true, createdAt: true, updatedAt: true },
    });
  }
}

/** A logger that keeps every line it is given, rendered the way a log sink would print it. */
export function capturingLogger() {
  const lines: string[] = [];
  const logger: Logger = {
    info: (message) => lines.push(message),
    error: (message, error) => lines.push(`${message} ${inspect(error, { depth: 5 })}`),
  };
  return { logger, lines };
}
