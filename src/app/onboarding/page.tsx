import { redirect } from 'next/navigation';
import { OnboardingForm } from '@/components/OnboardingForm';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Set up' };

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in');

  // RLS-limited read: only alias/onboarded_at of the caller's own row are visible.
  const { data: me } = await supabase.from('users').select('alias,onboarded_at').eq('id', user.id).maybeSingle();
  if (!me) redirect('/lobby');
  if (me.onboarded_at) redirect('/lobby');

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))]">
      <h1 className="text-4xl font-black leading-tight">Almost in.</h1>
      <p className="text-lg font-semibold text-white/90">Three quick choices. Nobody will see your name.</p>
      <OnboardingForm alias={me.alias as string} />
    </main>
  );
}
