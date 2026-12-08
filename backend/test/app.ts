import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../src/app';
import { createFileUrls } from '../src/lib/fileUrls';
import { capturingLogger, FakeSessions, InMemoryStorage } from './adapters';

export const allowedOrigin = 'http://localhost:3000';
/** The public URL the app under test is configured with: the site's, as under `docker compose up`. */
export const publicUrl = 'http://localhost:8080';

let db: PrismaClient | undefined;
afterAll(() => db?.$disconnect());

/**
 * Assembles the app the way production does, but with a real test Postgres,
 * in-memory file storage (signing links like production), fake sessions and a logger the test can read.
 */
export function createTestApp() {
  db ??= new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
  const fileUrls = createFileUrls('test-file-url-secret-of-32-chars!');
  const storage = new InMemoryStorage(fileUrls);
  const sessions = new FakeSessions(db);
  const { logger, lines: logs } = capturingLogger();
  const app = createApp({
    db,
    storage,
    fileUrls,
    sessions,
    logger,
    config: { allowedOrigins: [allowedOrigin], publicUrl },
  });

  const as = (cookie: string) => ({
    get: (url: string) => request(app).get(url).set('Cookie', cookie),
    post: (url: string) => request(app).post(url).set('Cookie', cookie),
    patch: (url: string) => request(app).patch(url).set('Cookie', cookie),
    put: (url: string) => request(app).put(url).set('Cookie', cookie),
    delete: (url: string) => request(app).delete(url).set('Cookie', cookie),
  });

  /** A signed-in user; `cookie` is the session cookie their requests carry. */
  const newUser = (name: string | null = 'Test Owner') => {
    const email = `${randomUUID()}@example.com`;
    const cookie = sessions.signIn({ email, name });
    return { email, cookie, ...as(cookie) };
  };

  return { app, storage, fileUrls, sessions, logs, newUser, anonymous: () => request(app) };
}

export type TestUser = ReturnType<ReturnType<typeof createTestApp>['newUser']>;

export const pdf = (text = 'hello') => Buffer.from(`%PDF-1.7\n${text}\n%%EOF\n`);

export async function createDataRoom(user: TestUser, name = 'Deal room') {
  const res = await user.post('/api/data-rooms').send({ name }).expect(201);
  return res.body.data as { id: string; name: string };
}

export async function createFolder(
  user: TestUser,
  dataRoomId: string,
  name: string,
  parentId?: string,
) {
  const res = await user.post('/api/folders').send({ name, dataRoomId, parentId }).expect(201);
  return res.body.data as { id: string; name: string; parentId: string | null };
}

export function upload(
  user: TestUser,
  fields: { dataRoomId: string; folderId?: string; name?: string },
  file: { content?: Buffer; filename?: string; contentType?: string } = {},
) {
  const req = user.post('/api/files/upload').field('dataRoomId', fields.dataRoomId);
  if (fields.folderId) req.field('folderId', fields.folderId);
  if (fields.name) req.field('name', fields.name);
  return req.attach('file', file.content ?? pdf(), {
    filename: file.filename ?? 'document.pdf',
    contentType: file.contentType ?? 'application/pdf',
  });
}

export async function uploadFile(
  user: TestUser,
  fields: { dataRoomId: string; folderId?: string; name: string },
  content = pdf(),
) {
  const res = await upload(user, fields, { content }).expect(201);
  return res.body.data as {
    id: string;
    name: string;
    folderId: string | null;
    fileSize: number;
    mimeType: string;
  };
}

export async function contents(user: TestUser, dataRoomId: string, folderId?: string) {
  const res = await user
    .get(`/api/data-rooms/${dataRoomId}/contents`)
    .query(folderId ? { folderId } : {})
    .expect(200);
  return res.body.data as {
    dataRoom: { id: string; name: string };
    folder: { id: string; name: string; parentId: string | null } | null;
    breadcrumb: { id: string; name: string }[];
    folders: { id: string; name: string; _count: { children: number; files: number } }[];
    files: { id: string; name: string; fileSize: number; mimeType: string }[];
  };
}
