import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { publicEnv, serverEnv } from '@/lib/config/env';

let client: SupabaseClient | undefined;

/** Service-role client. Bypasses RLS. Server code only. */
export function createAdminClient(): SupabaseClient {
  if (client) return client;
  client = createClient(publicEnv().NEXT_PUBLIC_SUPABASE_URL, serverEnv().SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
