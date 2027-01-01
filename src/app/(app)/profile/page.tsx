import Link from 'next/link';
import { redirect } from 'next/navigation';
import { InstallCard } from '@/components/InstallCard';
import { NotificationSettings } from '@/components/NotificationSettings';
import { ProfileForm } from '@/components/ProfileForm';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  // first_name / about are server-only columns, read with the service role for the signed-in user only.
  const { data: me } = await createAdminClient().from('users')
    .select('alias,intent,interests,first_name,about,verified_girl,badges,notif_prefs').eq('id', user.id).maybeSingle();
  if (!me) redirect('/login');

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-3xl font-extrabold">Profile</h1>
        <p className="mt-1 muted">You’re <strong className="text-ink">{me.alias as string}</strong> to everyone until a mutual reveal.</p>
        {((me.badges as string[]) ?? []).length > 0 && <p className="mt-2 flex flex-wrap gap-2">{(me.badges as string[]).map((b) => <span key={b} className="chip capitalize">{b}</span>)}</p>}
      </header>
      <ProfileForm intent={me.intent as string} interests={(me.interests as string[]) ?? []} firstName={(me.first_name as string | null) ?? ''} about={(me.about as string | null) ?? ''} />
      <NotificationSettings initial={me.notif_prefs as { session: boolean; match: boolean; message: boolean; keep: boolean; rewards: boolean }} />
      <InstallCard />
      <section className="card space-y-3">
        <h2 className="text-lg font-bold">Account</h2>
        <form action="/api/auth/signout" method="post"><button className="btn-secondary w-full">Log out</button></form>
        <p className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-iu-700">
          <Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/contact">Contact</Link><Link href="/appeal">Appeal a decision</Link>
        </p>
      </section>
    </div>
  );
}
