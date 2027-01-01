import { redirect } from 'next/navigation';
import { OnboardingForm } from '@/components/OnboardingForm';
import { AuthShell } from '@/components/AuthShell';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Set up your profile' };

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  // RLS-limited read: only the caller's own alias and onboarding status are visible to this client.
  const { data: me } = await supabase.from('users').select('alias,onboarded_at').eq('id', user.id).maybeSingle();
  if (!me) redirect('/login');
  if (me.onboarded_at) redirect('/home');
  return (
    <AuthShell title="Almost in" subtitle="Three quick choices. Nobody will see your name.">
      <OnboardingForm alias={me.alias as string} />
    </AuthShell>
  );
}
