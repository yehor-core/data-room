import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { createFileUrls } from '../../lib/fileUrls';
import { createLocalFileStorage } from '../localFileStorage';

let parent: string;
let directory: string;
const fileUrls = createFileUrls('s'.repeat(32));
const storage = () => createLocalFileStorage({ directory, fileUrls });
const put = (content = '%PDF-1.7 hello', name = 'Term Sheet.PDF') =>
  storage().put({ name, content: Buffer.from(content), contentType: 'application/pdf' });
const read = async (filePath: string) => {
  const content = await storage().read(filePath);
  return content && text(content);
};

beforeEach(async () => {
  parent = await mkdtemp(path.join(tmpdir(), 'local-file-storage-'));
  directory = path.join(parent, 'files');
});
afterEach(() => rm(parent, { recursive: true, force: true }));

describe('createLocalFileStorage', () => {
  it('stores content under uploads/ with a new name that keeps the extension', async () => {
    const filePath = await put();

    expect(filePath).toMatch(/^uploads\/[0-9a-f-]{36}\.pdf$/);
    expect(await read(filePath)).toBe('%PDF-1.7 hello');
    expect(await readdir(path.join(directory, 'uploads'))).toEqual([path.basename(filePath)]);
  });

  it('gives every upload its own path', async () => {
    const first = await put('one');
    const second = await put('two');

    expect(first).not.toBe(second);
    expect([await read(first), await read(second)]).toEqual(['one', 'two']);
  });

  it('signs URLs with the given signer', async () => {
    const filePath = await put();

    const url = new URL(await storage().signedUrl(filePath, 60), 'http://api.test');

    expect(url.pathname).toBe('/api/files/content');
    expect(fileUrls.verify(Object.fromEntries(url.searchParams))).toBe(filePath);
  });

  it('reads nothing where there is no file', async () => {
    await put();

    expect(await read('uploads/missing.pdf')).toBeNull();
    expect(await read('uploads')).toBeNull();
  });

  it.each([
    ['a parent directory', '../secret.txt'],
    ['a traversal through uploads', 'uploads/../../secret.txt'],
    ['a null byte', 'uploads/a.pdf\0.txt'],
    ['the storage directory itself', '.'],
  ])('refuses to read %s', async (_case, filePath) => {
    await writeFile(path.join(parent, 'secret.txt'), 'secret');

    expect(await read(filePath)).toBeNull();
  });

  it('refuses to read an absolute path', async () => {
    const secret = path.join(parent, 'secret.txt');
    await writeFile(secret, 'secret');

    expect(await read(secret)).toBeNull();
  });

  it('removes files and ignores ones already gone', async () => {
    const kept = await put('kept');
    const removed = await put('removed');

    await storage().remove([removed, 'uploads/missing.pdf']);

    expect(await read(removed)).toBeNull();
    expect(await read(kept)).toBe('kept');
  });

  it('refuses to remove a path outside the storage directory', async () => {
    await writeFile(path.join(parent, 'secret.txt'), 'secret');

    await expect(storage().remove(['../secret.txt'])).rejects.toThrow(
      'Storage path leads out of the storage directory',
    );
    expect(await readdir(parent)).toContain('secret.txt');
  });
});
