import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { renderApp, server } from '@/test/renderApp';
import { googleSignInUrl, seedDataRoom } from '@/test/fakeApi';
import { API_URL } from '@/test/urls';

const googleButton = () => screen.findByRole('button', { name: /continue with google/i });

describe('Signing in with Google', () => {
  it('asks the backend to start Google sign-in and goes where it says', async () => {
    let started: unknown;
    server.events.on('request:start', async ({ request }) => {
      if (request.url === `${API_URL}/auth/sign-in/social`) started = await request.clone().json();
    });
    const { user } = renderApp('/login', { signedIn: false });

    await user.click(await googleButton());

    expect(await screen.findByText('Signing in...')).toBeInTheDocument();
    expect(started).toEqual({
      provider: 'google',
      callbackURL: window.location.origin,
      errorCallbackURL: `${window.location.origin}/login`,
    });
    await waitFor(() => expect(window.location.href).toBe(googleSignInUrl));
  });

  it('says so when Google sign-in cannot start', async () => {
    server.use(
      http.post(`${API_URL}/auth/sign-in/social`, () =>
        HttpResponse.json({ message: 'Provider not found' }, { status: 404 }),
      ),
    );
    const { user } = renderApp('/login', { signedIn: false });

    await user.click(await googleButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Failed to sign in with Google: Provider not found',
    );
    expect(await googleButton()).toBeEnabled();
  });

  it('lands me on my data rooms list, greeted once, when Google returns me signed in', async () => {
    seedDataRoom('Deals');
    const { user, unmount } = renderApp('/login', { signedIn: false });
    await user.click(await googleButton());
    await waitFor(() => expect(window.location.href).toBe(googleSignInUrl));
    unmount();

    // Google and the backend's callback have set the session cookie; the browser loads the app again.
    renderApp('/login');

    expect(await screen.findByRole('heading', { name: 'Data Rooms' })).toBeInTheDocument();
    expect(await screen.findByText('Deals')).toBeInTheDocument();
    expect(screen.getByText('Olivia Owner')).toBeInTheDocument();
    expect(screen.getAllByText('Successfully logged in!')).toHaveLength(1);
  });
});
