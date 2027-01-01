import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

/** Server-side gate: signed in and listed in the admins table (password login; MFA was removed by decision). */
export async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');

  const { data: row } = await createAdminClient().from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!row) redirect('/');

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
