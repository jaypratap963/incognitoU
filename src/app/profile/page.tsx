import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ProfileForm } from '@/components/ProfileForm';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const metadata = { title: 'Your profile' };

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in');
  // first_name / about are server-only columns, so this page reads them with the service role for the signed-in user only.
  const { data: me } = await createAdminClient().from('users')
    .select('alias,intent,interests,first_name,about,onboarded_at').eq('id', user.id).maybeSingle();
  if (!me) redirect('/lobby');
  if (!me.onboarded_at) redirect('/onboarding');

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))]">
      <Link href="/lobby" className="font-bold text-white/90">← Lobby</Link>
      <h1 className="text-4xl font-black leading-tight">Your profile</h1>
      <p className="font-semibold text-white/90">You’re <span className="font-black">{me.alias as string}</span> to everyone until a mutual reveal.</p>
      <ProfileForm intent={me.intent as string} interests={(me.interests as string[]) ?? []}
        firstName={(me.first_name as string | null) ?? ''} about={(me.about as string | null) ?? ''} />
    </main>
  );
}
