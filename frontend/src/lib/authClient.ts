// The Better Auth client. Its endpoints are the backend's /api/auth, next to the rest of the API; the session is an
// httpOnly cookie that the browser keeps and sends.
import { createAuthClient } from 'better-auth/react';
import { API_URL } from '../data/api';

export const authClient = createAuthClient({
  // Better Auth wants an absolute URL; in production API_URL is the path `/api` on the site's origin.
  baseURL: new URL(`${API_URL}/auth`, window.location.origin).href,
});
