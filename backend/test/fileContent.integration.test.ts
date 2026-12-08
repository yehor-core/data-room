import { createDataRoom, createTestApp, pdf, publicUrl, uploadFile, type TestUser } from './app';

/** The path and query of a URL, the part supertest requests from the app under test. */
const pathOf = (url: string) => {
  const { pathname, search } = new URL(url, 'http://api.test');
  return `${pathname}${search}`;
};

async function viewLink(user: TestUser, content = pdf('term sheet')) {
  const room = await createDataRoom(user);
  const file = await uploadFile(user, { dataRoomId: room.id, name: 'Term sheet.pdf' }, content);
  const res = await user.get(`/api/files/${file.id}/view`).expect(200);
  return { file, url: res.body.data.url as string };
}

/** A signed link's query with one parameter changed. */
const withParam = (url: string, name: string, value: string) => {
  const changed = new URL(url, 'http://api.test');
  changed.searchParams.set(name, value);
  return pathOf(changed.href);
};

describe('file content', () => {
  it('serves the file to whoever holds the view link, without a session', async () => {
    const { newUser, anonymous } = createTestApp();
    const { url } = await viewLink(newUser(), pdf('term sheet'));

    const res = await anonymous().get(pathOf(url)).buffer(true).expect(200);

    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe('inline');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['content-security-policy']).toBeUndefined();
    expect(res.body).toEqual(pdf('term sheet'));
  });

  // nginx forwards the Host without its port; a client may send any Host at all.
  it.each([
    ['without the port, as nginx forwards it', 'localhost'],
    ['with another port', 'localhost:4444'],
    ['of another site', 'attacker.example:443'],
  ])('gives an absolute link on the public URL, whatever the Host (%s)', async (_case, host) => {
    const { newUser } = createTestApp();
    const owner = newUser();
    const room = await createDataRoom(owner);
    const file = await uploadFile(owner, { dataRoomId: room.id, name: 'Teaser.pdf' });

    const res = await owner
      .get(`/api/files/${file.id}/view`)
      .set('Host', host)
      .set('X-Forwarded-Proto', 'https')
      .expect(200);

    const url = new URL(res.body.data.url);
    expect(url.origin).toBe(publicUrl);
    expect(url.href).toMatch(/\/api\/files\/content\?path=.+&exp=\d+&sig=.+$/);
  });

  it.each([
    ['a changed signature', (url: string) => withParam(url, 'sig', 'A'.repeat(43))],
    ['a later expiry', (url: string) => withParam(url, 'exp', '9999999999')],
    ['another path', (url: string) => withParam(url, 'path', 'objects/other')],
    ['a traversal path', (url: string) => withParam(url, 'path', '../../etc/passwd')],
    ['no signature', (url: string) => pathOf(url).replace(/&sig=[^&]*/, '')],
    ['no parameters at all', () => '/api/files/content'],
  ])('refuses a link with %s', async (_case, tamper) => {
    const { newUser, anonymous } = createTestApp();
    const { url } = await viewLink(newUser());

    const res = await anonymous().get(tamper(url)).expect(404);

    expect(res.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'This file link is invalid or has expired' },
    });
  });

  it('refuses a link that has expired', async () => {
    const { newUser, anonymous, storage, fileUrls } = createTestApp();
    await viewLink(newUser());
    const [path] = storage.objects.keys();

    const res = await anonymous().get(fileUrls.sign(path, -1)).expect(404);

    expect(res.body.error.message).toBe('This file link is invalid or has expired');
  });

  it('answers 404 once the file is deleted, even within the link lifetime', async () => {
    const { newUser, anonymous } = createTestApp();
    const owner = newUser();
    const { file, url } = await viewLink(owner);
    await owner.delete(`/api/files/${file.id}`).expect(204);

    const res = await anonymous().get(pathOf(url)).expect(404);

    expect(res.body.error).toEqual({ code: 'NOT_FOUND', message: 'File not found' });
  });
});
