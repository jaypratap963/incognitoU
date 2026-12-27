import { createAdminClient } from '@/lib/supabase/admin';

export interface Rule { key: string; windowSeconds: number; max: number }

/** Postgres-backed fixed-window limiter (see rl_hit in migrations). Fails closed. */
export async function allowAll(rules: Rule[]): Promise<boolean> {
  const admin = createAdminClient();
  let allowed = true;
  for (const r of rules) {
    const { data, error } = await admin.rpc('rl_hit', {
      p_key: r.key, p_window_seconds: r.windowSeconds, p_max: r.max,
    });
    if (error) throw new Error(`rate limiter failed: ${error.message}`);
    if (data !== true) allowed = false;
  }
  return allowed;
}
