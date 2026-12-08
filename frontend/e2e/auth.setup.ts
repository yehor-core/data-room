import { expect, test as setup } from '@playwright/test';
import { BACKEND_URL } from './support/stack';
import { outsider, owner, saveStorageState } from './support/users';

// Real users and sessions in the e2e database, as Better Auth leaves them after a Google sign-in; the app has no
// test-only way in.
for (const user of [owner, outsider]) {
  setup(`sign in ${user.email}`, async ({ request }) => {
    const cookie = await saveStorageState(user);

    const me = await request.get(`${BACKEND_URL}/api/auth/me`, { headers: { Cookie: cookie } });
    expect(me.status()).toBe(200);
  });
}
