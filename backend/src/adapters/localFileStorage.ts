import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { FileUrls } from '../lib/fileUrls';
import { FileStorage } from '../ports';

/**
 * Keeps file content in a directory of the local filesystem (in production a Docker volume). Paths are
 * `uploads/<uuid><ext>` relative to that directory; signed URLs point at the app's own file content route.
 */
export function createLocalFileStorage({
  directory,
  fileUrls,
}: {
  directory: string;
  fileUrls: FileUrls;
}): FileStorage {
  const root = resolve(directory);

  /** The file a storage path names, or null when the path would lead out of the storage directory. */
  const fileAt = (path: string) => {
    if (path.includes('\0')) return null;
    const file = resolve(root, path);
    return file.startsWith(root + sep) ? file : null;
  };

  /** Paths given to put() and remove() come from this adapter, so one that leads out is a bug. */
  const fileInside = (path: string) => {
    const file = fileAt(path);
    if (!file) throw new Error(`Storage path leads out of the storage directory: ${path}`);
    return file;
  };

  return {
    async put({ name, content }) {
      const path = `uploads/${randomUUID()}${extname(name).toLowerCase()}`;
      const file = fileInside(path);
      await mkdir(dirname(file), { recursive: true });
      // `wx` fails rather than overwrite, like an upload to object storage without upsert.
      await writeFile(file, content, { flag: 'wx' });
      return path;
    },

    async signedUrl(path, expiresInSeconds) {
      return fileUrls.sign(path, expiresInSeconds);
    },

    async read(path) {
      const file = fileAt(path);
      if (!file) return null;
      const found = await stat(file).catch(() => null);
      return found?.isFile() ? createReadStream(file) : null;
    },

    async remove(paths) {
      await Promise.all(paths.map((path) => rm(fileInside(path), { force: true })));
    },
  };
}
