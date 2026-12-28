import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export interface Member { userId: string }

/** Returns the signed-in, non-banned member, or null. */
export async function currentMember(): Promise<Member | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await createAdminClient().from('users').select('id,status').eq('id', user.id).maybeSingle();
  if (!data || data.status === 'banned') return null;
  return { userId: user.id };
}

/** Admin API gate: signed in, listed in admins, MFA verified. */
export async function currentAdmin(): Promise<{ userId: string } | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: row } = await createAdminClient().from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!row) return null;
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return aal?.currentLevel === 'aal2' ? { userId: user.id } : null;
}
