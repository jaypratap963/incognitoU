import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

/** Server-side gate: signed in + in admins table + MFA verified (aal2). */
export async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');

  const { data: row } = await createAdminClient().from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!row) redirect('/');

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== 'aal2') redirect('/admin/mfa');
  return user;
}

export async function requireAdminSession() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');
  const { data: row } = await createAdminClient().from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!row) redirect('/');
  return user;
}
