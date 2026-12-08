import { createFileUrls } from '../fileUrls';

const secret = 's'.repeat(32);
const signedAt = Date.parse('2026-01-01T00:00:00Z');

/** The query of a URL signed at `signedAt`, as Express parses it. */
const signedQuery = (path = 'uploads/a.pdf', expiresInSeconds = 60, key = secret) => {
  const url = new URL(
    createFileUrls(key, () => signedAt).sign(path, expiresInSeconds),
    'http://api.test',
  );
  return Object.fromEntries(url.searchParams);
};
const verifyAt = (time: number, query: Record<string, unknown>) =>
  createFileUrls(secret, () => time).verify(query);

describe('createFileUrls', () => {
  it('signs a URL to the file content route', () => {
    const url = createFileUrls(secret, () => signedAt).sign('uploads/a.pdf', 60);

    expect(url).toMatch(/^\/api\/files\/content\?path=uploads%2Fa\.pdf&exp=\d+&sig=[\w-]+$/);
  });

  it('accepts its own URL until it expires', () => {
    const query = signedQuery();

    expect(verifyAt(signedAt, query)).toBe('uploads/a.pdf');
    expect(verifyAt(signedAt + 59_999, query)).toBe('uploads/a.pdf');
  });

  it('rejects the URL once it has expired', () => {
    expect(verifyAt(signedAt + 60_000, signedQuery())).toBeNull();
  });

  it.each([
    ['another path', { path: 'uploads/b.pdf' }],
    ['a traversal path', { path: '../../etc/passwd' }],
    ['a later expiry', { exp: String(Math.floor(signedAt / 1000) + 3600) }],
    ['an altered signature', { sig: 'A'.repeat(43) }],
    ['a truncated signature', { sig: 'abc' }],
    ['an expiry that is not a whole number', { exp: '1e99' }],
  ])('rejects a URL with %s', (_case, change) => {
    expect(verifyAt(signedAt, { ...signedQuery(), ...change })).toBeNull();
  });

  it('rejects a URL signed with another secret', () => {
    expect(verifyAt(signedAt, signedQuery('uploads/a.pdf', 60, 'o'.repeat(32)))).toBeNull();
  });

  it.each([
    ['nothing', {}],
    ['a repeated parameter', { ...signedQuery(), path: ['uploads/a.pdf', 'uploads/b.pdf'] }],
  ])('rejects a query with %s', (_case, query) => {
    expect(verifyAt(signedAt, query)).toBeNull();
  });
});
