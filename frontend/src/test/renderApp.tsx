// Renders the whole app (real providers, real routes, real client data module) in a memory router, with the
// network served by MSW.
import { server } from './server';
import React from 'react';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { http } from 'msw';
import { AppProviders, AppRoutes } from '@/App';
import { createQueryClient } from '@/data/queryClient';
import { authClient } from '@/lib/authClient';
import { signInTestUser } from './fakeApi';

export { server };

// The Better Auth client keeps the session in a module-level store and takes a session it fetched less than a second
// ago as current. Each render starts from "not known yet", so the app asks the fake backend for this test's session.
function forgetSession() {
  const { session } = authClient.$store.atoms;
  session.set({ ...session.get(), data: null, error: null, isPending: true, isRefetching: false });
  authClient.$store.notify('$sessionSignal');
}

export function renderApp(path = '/', { signedIn = true } = {}) {
  if (signedIn) signInTestUser();
  forgetSession();
  const queryClient = createQueryClient();
  // Retries only slow tests down; every failure a test simulates is meant to be final.
  queryClient.setDefaultOptions({
    queries: { ...queryClient.getDefaultOptions().queries, retry: false },
  });
  const user = userEvent.setup();
  const { unmount } = render(
    <AppProviders queryClient={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  );
  return { user, unmount };
}

/**
 * Holds matching requests until the returned function is called; they are then answered as usual.
 * Lets a test look at the UI while a change is still pending.
 */
export function holdRequests(method: 'get' | 'post' | 'patch' | 'delete', url: string) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  // A resolver that returns nothing passes the request on to the next matching handler.
  server.use(http[method](url, () => gate.then(() => undefined)));
  return release;
}
