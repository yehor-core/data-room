import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { inspect } from 'node:util';
import type { FileUrls } from '../src/lib/fileUrls';
import type { Logger } from '../src/lib/logger';
import type { FileStorage, Identity, TokenVerifier } from '../src/ports';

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

export class FakeTokenVerifier implements TokenVerifier {
  private readonly identities = new Map<string, Identity>();
  calls = 0;

  issue(identity: Identity) {
    const token = `token-${randomUUID()}`;
    this.identities.set(token, identity);
    return token;
  }

  async verify(token: string) {
    this.calls += 1;
    return this.identities.get(token) ?? null;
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
