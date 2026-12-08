import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { renderApp, server } from '@/test/renderApp';
import { seedDataRoom, sessionToken, testUser } from '@/test/fakeApi';
import { API_URL } from '@/test/urls';

const loginPage = () => screen.findByRole('button', { name: /continue with google/i });

describe('Authentication', () => {
  it('loads my profile once per app start and shows who is signed in', async () => {
    seedDataRoom('Deals');
    let profileRequests = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url === `${API_URL}/auth/me`) profileRequests++;
    });

    renderApp('/');

    expect(await screen.findByText('Deals')).toBeInTheDocument();
    expect(screen.getByText('Olivia Owner')).toBeInTheDocument();
    expect(profileRequests).toBe(1);
  });

  it('sends the session cookie with every request, and no token header', async () => {
    seedDataRoom('Deals');
    const requests: Request[] = [];
    server.events.on('request:start', ({ request }) => {
      requests.push(request);
    });

    renderApp('/');
    await screen.findByText('Deals');

    expect(requests.length).toBeGreaterThan(2);
    for (const request of requests) {
      expect(request.credentials).toBe('include');
      expect(request.headers.get('authorization')).toBeNull();
    }
  });

  it('sends a visitor without a session to the sign-in page', async () => {
    renderApp('/data-rooms/room-1', { signedIn: false });

    expect(await loginPage()).toBeInTheDocument();
  });

  it('returns me to the sign-in page when I sign out', async () => {
    seedDataRoom('Deals');
    let signOuts = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'POST' && request.url === `${API_URL}/auth/sign-out`) signOuts++;
    });
    const { user } = renderApp('/');
    await screen.findByText('Deals');

    await user.click(screen.getByRole('button', { name: /logout/i }));

    expect(await loginPage()).toBeInTheDocument();
    expect(signOuts).toBe(1);
  });

  it('shows the sign-in page, not an error, when the profile cannot be loaded', async () => {
    server.use(
      http.get(`${API_URL}/auth/me`, () => new Response(null, { status: 401 }), { once: true }),
    );
    renderApp('/');

    expect(await loginPage()).toBeInTheDocument();
  });

  it('shows the sign-in page when the session cannot be checked', async () => {
    server.use(
      http.get(`${API_URL}/auth/get-session`, () => new HttpResponse(null, { status: 500 })),
    );
    renderApp('/');

    expect(await loginPage()).toBeInTheDocument();
  });

  it('writes no session, token or email to the browser console', async () => {
    const spies = (['log', 'info', 'debug', 'warn', 'error'] as const).map((method) =>
      jest.spyOn(console, method),
    );
    seedDataRoom('Deals');
    const { user } = renderApp('/');
    await screen.findByText('Deals');
    await user.click(screen.getByRole('button', { name: /logout/i }));
    await loginPage();

    const written = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    for (const secret of [sessionToken, testUser.email]) {
      expect(written).not.toContain(secret);
    }
    spies.forEach((spy) => spy.mockRestore());
  });
});
