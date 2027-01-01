'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, CalendarClock, Clock, Loader2, ShieldAlert, Sparkles, X } from 'lucide-react';
import { formatIst } from '@/lib/domain/nextSession';
import { usePush } from '@/lib/push/client';
import { NotificationPrompt } from './NotificationPrompt';

interface LobbyState {
  now: string;
  next: { startsAt: string; endsAt: string; live: boolean };
  session: { id: string; startsAt: string; endsAt: string; live: boolean } | null;
  activeMatch: { id: string; expiresAt: string; state: string } | null;
  checkin: { state: 'waiting' | 'admitted' | 'in_chat' | 'left'; paused: boolean; softPrompt: boolean; queue?: { position: number; total: number; etaMinutes: number | null } } | null;
  endedMatch: { id: string; reason: string; byMe: boolean } | null;
  nextRoundInSeconds: number | null;
}
interface Me {
  alias: string; status: string; suspendedUntil: string | null; warning: string | null;
  canUseTrusted: boolean; trustedCredits: number; queueBoostMinutes: number; verified: boolean;
}

async function call(url: string, body?: unknown) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  return (await res.json().catch(() => ({}))) as Record<string, unknown> & { ok?: boolean; message?: string };
}

const ENDED_TEXT: Record<string, string> = {
  leave: 'They’ve left the chat.', skip: 'That chat has ended.', block: 'That chat has ended.',
  expired: 'That chat’s time is up.', report: 'That chat has ended.',
};

export function HomeClient() {
  const router = useRouter();
  const push = usePush();
  const [state, setState] = useState<LobbyState | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askPush, setAskPush] = useState(false);
  const [trusted, setTrusted] = useState(false);
  const searching = useRef(false);

  const loadMe = useCallback(async () => { const j = await call('/api/me'); if (j.ok) setMe(j as unknown as Me); }, []);
  useEffect(() => { loadMe(); }, [loadMe]);

  const refresh = useCallback(async () => {
    const json = (await call('/api/session/state')) as unknown as LobbyState & { ok?: boolean };
    if (json.ok === false || !('now' in json)) return;
    setState(json);
    if (json.activeMatch && searching.current) { searching.current = false; router.push(`/chat/${json.activeMatch.id}`); return; }
    searching.current = json.checkin?.state === 'admitted' && !json.activeMatch;
  }, [router]);

  const checkedIn = Boolean(state?.checkin);
  const waiting = state?.checkin?.state === 'waiting';
  useEffect(() => {
    let stop = false; let t: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (stop) return;
      if (document.visibilityState === 'visible') await refresh().catch(() => {});
      t = setTimeout(loop, waiting ? 8000 : checkedIn ? 5000 : 15000);
    };
    loop();
    return () => { stop = true; clearTimeout(t); };
  }, [refresh, waiting, checkedIn]);

  async function act(action: 'in' | 'out' | 'resume') {
    setBusy(true); setError(null); setAskPush(false);
    const j = await call('/api/session/checkin', { action, trusted: action === 'in' && trusted });
    setBusy(false);
    if (!j.ok) setError(j.message ?? 'Something went wrong.');
    await Promise.all([refresh(), loadMe()]);
  }
  function startCheckin() {
    if (push.state === 'default') setAskPush(true); else act('in');
  }

  if (!state || !me) {
    return <div className="space-y-4" aria-busy="true"><div className="h-9 w-48 animate-pulse rounded-lg bg-line" /><div className="h-48 animate-pulse rounded-2xl bg-line" /></div>;
  }
  const { session, checkin, activeMatch, endedMatch } = state;
  const suspended = me.status === 'suspended' && me.suspendedUntil && new Date(me.suspendedUntil) > new Date();

  return (
    <div className="space-y-4">
      <header>
        <p className="text-sm font-semibold muted">You’re chatting as</p>
        <h1 className="text-3xl font-extrabold">{me.alias}{me.verified && <span className="ml-2 align-middle rounded-full bg-iu-100 px-2.5 py-1 text-xs font-bold text-iu-800">Verified</span>}</h1>
      </header>

      {error && <p role="alert" className="error">{error}</p>}

      {suspended && (
        <section className="card flex gap-3 !border-rose-200 !bg-rose-50">
          <ShieldAlert className="shrink-0 text-rose-700" aria-hidden="true" />
          <div className="text-sm"><p className="font-bold text-rose-800">Your account is suspended until {new Date(me.suspendedUntil!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.</p>
            <p className="mt-1 text-rose-800/90">You can’t check in for now. If you think this is a mistake, <Link href="/appeal" className="font-semibold underline">send an appeal</Link>.</p></div>
        </section>
      )}
      {me.warning && (
        <section className="card flex items-start gap-3 !border-amber-200 !bg-amber-50">
          <ShieldAlert className="shrink-0 text-amber-700" aria-hidden="true" />
          <p className="flex-1 text-sm font-medium text-amber-900">{me.warning}</p>
          <button aria-label="Dismiss warning" className="rounded-lg p-1 hover:bg-amber-100" onClick={async () => { await call('/api/me', { dismissWarning: true }); loadMe(); }}><X size={18} /></button>
        </section>
      )}

      <NotificationPrompt />

      {activeMatch && (
        <section className="card space-y-3">
          <h2 className="text-lg font-bold">You have an active chat</h2>
          <Link href={`/chat/${activeMatch.id}`} className="btn-primary w-full">Open chat</Link>
        </section>
      )}

      {!activeMatch && endedMatch && checkin?.state === 'in_chat' && (
        <section className="card space-y-3">
          <h2 className="text-lg font-bold">{ENDED_TEXT[endedMatch.reason] ?? 'That chat has ended.'}</h2>
          <p className="muted">No pressure. Want a new match?</p>
          <button className="btn-primary w-full" disabled={busy} onClick={() => act('resume')}>Find a new match</button>
          <button className="btn-secondary w-full" disabled={busy} onClick={() => act('out')}>I’m done for tonight</button>
        </section>
      )}

      {!activeMatch && !(endedMatch && checkin?.state === 'in_chat') && (
        <section className="card space-y-4">
          {!session && (
            <>
              <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarClock size={20} className="text-iu-700" aria-hidden="true" />Next session</h2>
              <p className="text-2xl font-extrabold text-iu-800">{formatIst(new Date(state.next.startsAt))} IST</p>
              <p className="text-sm muted">Check-in opens 3 hours before. We’ll let you know if notifications are on.</p>
            </>
          )}

          {session && !checkin && !askPush && (
            <>
              <h2 className="text-lg font-bold">{session.live ? 'Tonight’s session is live' : 'Next session'}</h2>
              <p className="text-2xl font-extrabold text-iu-800">{session.live ? `Until ${formatIst(new Date(session.endsAt))} IST` : `${formatIst(new Date(session.startsAt))} IST`}</p>
              {me.canUseTrusted && (
                <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-iu-50 p-3 text-sm font-medium">
                  <input type="checkbox" className="mt-0.5 h-5 w-5 accent-iu-700" checked={trusted} onChange={(e) => setTrusted(e.target.checked)} />
                  <span><strong>Trusted-only tonight</strong><br /><span className="muted">Only match with people who’ve built a good record. Uses 1 of your {me.trustedCredits} credits.</span></span>
                </label>
              )}
              <button className="btn-primary w-full !py-3.5 !text-base" disabled={busy || Boolean(suspended)} onClick={startCheckin}>I’m in tonight</button>
              <p className="text-sm muted">Keep this page open while you wait. Nobody sees your name.</p>
            </>
          )}

          {session && !checkin && askPush && (
            <>
              <h2 className="flex items-center gap-2 text-lg font-bold"><Bell size={20} className="text-iu-700" aria-hidden="true" />Turn on notifications first?</h2>
              <p className="muted">We’ll ping you the moment you’re matched, even if you switch apps.</p>
              <button className="btn-primary w-full" disabled={busy} onClick={async () => { setBusy(true); await push.enable(); setBusy(false); act('in'); }}>Turn on and check in</button>
              <button className="btn-secondary w-full" disabled={busy} onClick={() => act('in')}>Not now, just check in</button>
            </>
          )}

          {checkin?.state === 'waiting' && checkin.queue && (
            <>
              <h2 className="flex items-center gap-2 text-lg font-bold"><Clock size={20} className="text-iu-700" aria-hidden="true" />You’re in the queue</h2>
              <p className="font-display text-6xl font-extrabold text-iu-700">#{checkin.queue.position}</p>
              <p>{checkin.queue.etaMinutes ? `Next opening in about ${checkin.queue.etaMinutes} min.` : 'Spots open as more girls check in.'}</p>
              {me.queueBoostMinutes > 0 && <p className="notice"><Sparkles size={14} className="mr-1 inline" aria-hidden="true" />Your queue boost (+{me.queueBoostMinutes} min) applies when you’re next in line.</p>}
              <p className="text-sm muted">Sessions are girls-first, so boys join in proportion to girls checked in. You’ll be let in automatically.</p>
            </>
          )}

          {checkin?.state === 'admitted' && !checkin.paused && (
            <>
              <h2 className="text-lg font-bold">Finding your match…</h2>
              <p className="flex items-center gap-2 font-medium text-iu-800" aria-live="polite">
                <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                {session?.live ? (state.nextRoundInSeconds !== null ? `Next round in about ${state.nextRoundInSeconds}s` : 'Matching…')
                  : `Matching starts at ${formatIst(new Date(session?.startsAt ?? state.next.startsAt))} IST`}
              </p>
            </>
          )}

          {checkin?.state === 'admitted' && checkin.paused && (
            <>
              <h2 className="text-lg font-bold">No one’s free right now</h2>
              <p className="muted">We paused your search so you’re not stuck waiting. Tap to keep looking.</p>
              <button className="btn-primary w-full" disabled={busy} onClick={() => act('resume')}>Keep looking</button>
            </>
          )}

          {checkin && checkin.state !== 'in_chat' && (
            <button className="btn-secondary w-full" disabled={busy} onClick={() => act('out')}>Leave tonight’s session</button>
          )}
        </section>
      )}

      {checkin?.softPrompt && (
        <p className="notice">A few chats ended quickly. Tip: open with a question about something you both like. The next person goes first this round.</p>
      )}
    </div>
  );
}
