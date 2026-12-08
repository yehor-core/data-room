import { createTestApp } from './app';

describe('authentication', () => {
  it('rejects a request without a session', async () => {
    const { anonymous } = createTestApp();

    const res = await anonymous().get('/api/auth/me').expect(401);

    expect(res.body).toEqual({
      success: false,
      error: { code: 'UNAUTHENTICATED', message: expect.any(String) },
    });
  });

  it('rejects a session cookie the auth provider does not know', async () => {
    const { anonymous } = createTestApp();

    const res = await anonymous()
      .get('/api/auth/me')
      .set('Cookie', 'fake.session=forged')
      .expect(401);

    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it("answers /api/auth/me with the signed-in user's profile", async () => {
    const { newUser } = createTestApp();
    const user = newUser('Ada Lovelace');

    const res = await user.get('/api/auth/me').expect(200);

    expect(res.body).toEqual({
      success: true,
      data: {
        id: expect.any(String),
        email: user.email,
        name: 'Ada Lovelace',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });
  });

  it('finds the same account on later requests', async () => {
    const { newUser } = createTestApp();
    const user = newUser();
    const first = await user.get('/api/auth/me').expect(200);

    const second = await user.get('/api/auth/me').expect(200);

    expect(second.body.data.id).toBe(first.body.data.id);
  });

  it.each([
    ['GET', '/api/data-rooms'],
    ['GET', '/api/data-rooms/any/contents'],
    ['POST', '/api/folders'],
    ['DELETE', '/api/files/any'],
  ])('guards %s %s', async (method, url) => {
    const { anonymous } = createTestApp();

    const res = await anonymous()[method.toLowerCase() as 'get'](url).expect(401);

    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it.each([
    ['GET', '/api/auth/me'],
    ['GET', '/api/data-rooms'],
    ['POST', '/api/folders'],
    ['GET', '/api/files/any/view'],
  ])('reads the session exactly once for %s %s', async (method, url) => {
    const { newUser, sessions } = createTestApp();
    const user = newUser();
    sessions.calls = 0;

    await user[method.toLowerCase() as 'get'](url);

    expect(sessions.calls).toBe(1);
  });

  describe("the auth provider's own endpoints", () => {
    it.each([
      ['GET', '/api/auth/get-session'],
      ['POST', '/api/auth/sign-in/social'],
      ['GET', '/api/auth/callback/google?code=abc&state=xyz'],
      ['POST', '/api/auth/sign-out'],
    ])('passes %s %s to it without a session', async (method, url) => {
      const { anonymous, sessions } = createTestApp();

      const res = await anonymous()[method.toLowerCase() as 'get'](url).expect(200);

      expect(res.body).toEqual({ handledBy: 'auth provider' });
      expect(sessions.handled).toEqual([expect.objectContaining({ method, url })]);
    });

    it('hands it the request body unread', async () => {
      const { anonymous, sessions } = createTestApp();

      await anonymous()
        .post('/api/auth/sign-in/social')
        .send({ provider: 'google', callbackURL: 'http://localhost:3000' })
        .expect(200);

      expect(JSON.parse(sessions.handled[0].body)).toEqual({
        provider: 'google',
        callbackURL: 'http://localhost:3000',
      });
    });
  });
});
