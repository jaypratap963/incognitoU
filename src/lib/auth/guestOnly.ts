import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

/** Logged-in members skip the login/sign-up pages. */
export async function redirectIfLoggedIn() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect('/home');
}
