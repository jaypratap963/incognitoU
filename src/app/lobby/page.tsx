import { redirect } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { createClient } from '@/lib/supabase/server';
import { currentOrNextSession, formatIst } from '@/lib/domain/nextSession';
import { INTERESTS, INTENTS } from '@/lib/domain/interests';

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

  const session = currentOrNextSession(new Date());
  const intent = INTENTS.find((i) => i.id === me.intent)?.label ?? '';
  const interests = (me.interests as string[]).map((id) => INTERESTS.find((i) => i.id === id)?.label ?? id);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-5 pb-16 pt-[max(2rem,env(safe-area-inset-top))]">
      <header className="flex items-center gap-3">
        <Logo size={40} />
        <span className="text-xl font-black">incognitoU</span>
        <span className="ml-auto"><SignOut small /></span>
      </header>

      <div>
        <p className="text-base font-semibold text-white/80">You’re chatting as</p>
        <h1 className="text-5xl font-black leading-none tracking-tight">{me.alias as string}</h1>
      </div>

      <section className="panel space-y-3">
        <h2 className="text-xl font-extrabold">{session.live ? 'Tonight’s session is live' : 'Next session'}</h2>
        <p className="text-lg font-bold text-iu-800">
          {session.live ? `Ends ${formatIst(session.end)} IST` : `${formatIst(session.start)} IST`}
        </p>
        <button className="btn-primary w-full" disabled>I’m in tonight</button>
        <p className="text-sm text-iu-800/80">Check-in and matching open in the next build. Your account is ready.</p>
      </section>

      <section className="rounded-[2rem] bg-white/10 p-6">
        <h2 className="text-lg font-extrabold">Your picks</h2>
        <p className="mt-1 font-semibold">{intent}</p>
        {interests.length > 0 && <p className="mt-1 text-white/85">{interests.join(', ')}</p>}
      </section>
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
