// Client data module for the signed-in session: the user's profile, and forgetting every cached response when the
// session ends. The session itself is a cookie the API client sends along.
import { useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { User } from '@/types';
import { api } from './api';

export function useSessionData() {
  const queryClient = useQueryClient();
  return useMemo(
    () => ({
      /** Without a session, nothing cached is kept for the next user. */
      sessionChanged(signedIn: boolean) {
        if (!signedIn) queryClient.clear();
      },
      /** The signed-in user's profile (`GET /api/auth/me`). */
      fetchProfile: () => api.get<User>('/auth/me'),
    }),
    [queryClient],
  );
}
