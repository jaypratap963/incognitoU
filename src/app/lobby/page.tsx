import { redirect } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { LobbyClient } from '@/components/LobbyClient';

export const metadata = { title: 'Lobby' };

export default async function LobbyPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/sign-in');

  const { data: me } = await supabase
    .from('users').select('alias,intent,interests,onboarded_at').eq('id', user.id).maybeSingle();

  if (!me) {
    return (
      <main className="mx-auto max-w-md px-5 pt-12">
        <div className="panel space-y-4">
          <p className="font-bold">This login has no member profile.</p>
          <SignOut />
        </div>
      </main>
    );
  }
  if (!me.onboarded_at) redirect('/onboarding');

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))]">
      <header className="flex items-center gap-3">
        <Logo size={40} />
        <span className="text-xl font-black">incognitoU</span>
        <span className="ml-auto flex items-center gap-2">
          <Link href="/profile" className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold hover:bg-white/20">Profile</Link>
          <SignOut small />
        </span>
      </header>

      <div>
        <p className="text-base font-semibold text-white/80">You’re chatting as</p>
        <h1 className="text-5xl font-black leading-none tracking-tight">{me.alias as string}</h1>
      </div>

      <LobbyClient />
    </main>
  );
}

function SignOut({ small = false }: { small?: boolean }) {
  return (
    <form action="/api/auth/signout" method="post">
      <button className={small ? 'rounded-full bg-white/10 px-4 py-2 text-sm font-bold hover:bg-white/20' : 'btn-primary'}>Sign out</button>
    </form>
  );
}
