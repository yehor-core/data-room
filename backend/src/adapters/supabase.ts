import { createClient } from '@supabase/supabase-js';
import { TokenVerifier } from '../ports';

/** Verifies Supabase Auth access tokens with the service-role client. */
export function createSupabaseTokenVerifier({
  url,
  serviceRoleKey,
}: {
  url: string;
  serviceRoleKey: string;
}): TokenVerifier {
  const supabase = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return {
    async verify(token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data.user.email) return null;
      return { email: data.user.email, name: data.user.user_metadata?.full_name ?? null };
    },
  };
}
