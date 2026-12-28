'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatIst } from '@/lib/domain/nextSession';

interface LobbyState {
  now: string;
  next: { startsAt: string; endsAt: string; live: boolean };
  session: { id: string; startsAt: string; endsAt: string; live: boolean } | null;
  activeMatch: { id: string; expiresAt: string; state: string } | null;
  checkin: {
    state: 'waiting' | 'admitted' | 'in_chat' | 'left';
    paused: boolean;
    softPrompt: boolean;
    queue?: { position: number; total: number; etaMinutes: number | null };
  } | null;
  endedMatch: { id: string; reason: string; byMe: boolean } | null;
  nextRoundInSeconds: number | null;
}

async function call(url: string, body?: unknown) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  return (await res.json().catch(() => ({}))) as Record<string, unknown> & { ok?: boolean; message?: string };
}

const ENDED_TEXT: Record<string, string> = {
  leave: 'They’ve left the chat.',
  skip: 'That chat has ended.',
  block: 'That chat has ended.',
  expired: 'That chat’s 24 hours are up.',
  report: 'That chat has ended.',
};

export function LobbyClient() {
  const router = useRouter();
  const [state, setState] = useState<LobbyState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const searching = useRef(false);

  const refresh = useCallback(async () => {
    const json = (await call('/api/session/state')) as unknown as LobbyState & { ok?: boolean };
    if (json.ok === false || !('now' in json)) return;
    setState(json);
    if (json.activeMatch && searching.current) { searching.current = false; router.push(`/chat/${json.activeMatch.id}`); return; }
    searching.current = json.checkin?.state === 'admitted' && !json.activeMatch;
  }, [router]);

  useEffect(() => {
    let stop = false; let t: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (stop) return;
      if (document.visibilityState === 'visible') await refresh().catch(() => {});
      const wait = state?.checkin?.state === 'waiting' ? 8000 : state?.checkin ? 5000 : 15000;
      t = setTimeout(loop, wait);
    };
    loop();
    return () => { stop = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, state?.checkin?.state, !!state?.checkin]);

  async function act(action: 'in' | 'out' | 'resume') {
    setBusy(true); setError(null);
    const json = await call('/api/session/checkin', { action });
    setBusy(false);
    if (!json.ok) setError(json.message ?? 'Something went wrong.');
    await refresh();
  }

  if (!state) return <div className="panel animate-pulse text-iu-800">Loading…</div>;
  const { session, checkin, activeMatch, endedMatch } = state;

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded-2xl bg-coral px-4 py-3 font-bold">{error}</p>}

      {activeMatch && (
        <section className="panel space-y-3">
          <h2 className="text-xl font-extrabold">You have an active chat</h2>
          <Link href={`/chat/${activeMatch.id}`} className="btn-primary w-full">Open chat</Link>
        </section>
      )}

      {!activeMatch && endedMatch && checkin?.state === 'in_chat' && (
        <section className="panel space-y-3">
          <h2 className="text-xl font-extrabold">{ENDED_TEXT[endedMatch.reason] ?? 'That chat has ended.'}</h2>
          <p className="text-iu-800/80">No pressure. Want a new match?</p>
          <button className="btn-primary w-full" disabled={busy} onClick={() => act('resume')}>Find a new match</button>
          <button className="btn w-full bg-iu-100 text-iu-800" disabled={busy} onClick={() => act('out')}>I’m done for tonight</button>
        </section>
      )}

      {!activeMatch && !(endedMatch && checkin?.state === 'in_chat') && (
        <section className="panel space-y-3">
          {!session && (
            <>
              <h2 className="text-xl font-extrabold">Next session</h2>
              <p className="text-lg font-bold text-iu-800">{formatIst(new Date(state.next.startsAt))} IST</p>
              <p className="text-sm text-iu-800/80">Check-in opens 3 hours before. Come back then.</p>
            </>
          )}

          {session && !checkin && (
            <>
              <h2 className="text-xl font-extrabold">{session.live ? 'Tonight’s session is live' : 'Next session'}</h2>
              <p className="text-lg font-bold text-iu-800">
                {session.live ? `Until ${formatIst(new Date(session.endsAt))} IST` : `${formatIst(new Date(session.startsAt))} IST`}
              </p>
              <button className="btn-primary w-full" disabled={busy} onClick={() => act('in')}>I’m in tonight</button>
              <p className="text-sm text-iu-800/80">Keep this page open while you wait. Nobody sees your name.</p>
            </>
          )}

          {checkin?.state === 'waiting' && checkin.queue && (
            <>
              <h2 className="text-xl font-extrabold">You’re in the queue</h2>
              <p className="text-5xl font-black text-iu-800">#{checkin.queue.position}</p>
              <p className="text-iu-800/90">
                {checkin.queue.etaMinutes
                  ? `Next opening in about ${checkin.queue.etaMinutes} min.`
                  : 'Spots open as more girls check in.'}
              </p>
              <p className="text-sm text-iu-800/70">Sessions are girls-first, so boys join in proportion to girls checked in. You’ll be let in automatically.</p>
            </>
          )}

          {checkin?.state === 'admitted' && !checkin.paused && (
            <>
              <h2 className="text-xl font-extrabold">Finding your match…</h2>
              <p className="flex items-center gap-2 text-iu-800" aria-live="polite">
                <span className="inline-block h-3 w-3 animate-ping rounded-full bg-coral" aria-hidden="true" />
                {session?.live
                  ? state.nextRoundInSeconds !== null ? `Next round in about ${state.nextRoundInSeconds}s` : 'Matching…'
                  : `Matching starts at ${formatIst(new Date(session?.startsAt ?? state.next.startsAt))} IST`}
              </p>
            </>
          )}

          {checkin?.state === 'admitted' && checkin.paused && (
            <>
              <h2 className="text-xl font-extrabold">No one’s free right now</h2>
              <p className="text-iu-800/80">We paused your search so you’re not stuck waiting. Tap to keep looking.</p>
              <button className="btn-primary w-full" disabled={busy} onClick={() => act('resume')}>Keep looking</button>
            </>
          )}

          {checkin && checkin.state !== 'in_chat' && (
            <button className="btn w-full bg-iu-100 text-iu-800" disabled={busy} onClick={() => act('out')}>Leave tonight’s session</button>
          )}
        </section>
      )}

      {checkin?.softPrompt && (
        <p className="rounded-[1.5rem] bg-white/10 p-4 font-semibold">
          A few chats ended quickly. Tip: open with a question about something you both like. The next person goes first this round.
        </p>
      )}
    </div>
  );
}
