'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createBrowserSupabase } from '@/lib/supabase/browser';
import { formatRemaining } from '@/lib/domain/reveal';
import { INTERESTS, INTENTS } from '@/lib/domain/interests';

interface Msg { id: string; side: 'a' | 'b'; text: string; at: string }
interface View {
  match: {
    id: string; side: 'a' | 'b'; state: 'open' | 'extended' | 'ended'; expiresAt: string; otherAlias: string;
    iKeep: boolean; theyKeep: boolean; reveal: 'none' | 'pending_mine' | 'pending_theirs' | 'revealed';
    ended: { reason: string; byMe: boolean } | null;
  };
  profile: { firstName: string | null; about: string | null; interests: string[]; intent: string } | null;
  messages: Msg[];
}

const MAX = 500;
const ENDED_TEXT: Record<string, string> = {
  leave: 'They’ve left the chat.', skip: 'This chat has ended.', block: 'This chat has ended.',
  expired: 'This chat’s time is up.', report: 'This chat has ended.',
};

async function api(url: string, body?: unknown) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> & { ok?: boolean; message?: string } };
}

export function ChatClient({ matchId }: { matchId: string }) {
  const router = useRouter();
  const [view, setView] = useState<View | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [live, setLive] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<'skip' | 'leave' | 'block' | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [sending, setSending] = useState(false);
  const cursor = useRef<string | undefined>(undefined);
  const seen = useRef(new Set<string>());
  const bottom = useRef<HTMLDivElement>(null);

  const addMessages = useCallback((list: Msg[]) => {
    const fresh = list.filter((m) => !seen.current.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => seen.current.add(m.id));
    setMessages((prev) => [...prev, ...fresh].sort((a, b) => a.at.localeCompare(b.at)));
  }, []);

  const load = useCallback(async () => {
    const q = cursor.current ? `?after=${encodeURIComponent(cursor.current)}` : '';
    const { status, json } = await api(`/api/chat/${matchId}${q}`);
    if (status === 404) { setMissing(true); return; }
    if (!json.ok) return;
    const v = json as unknown as View;
    setView(v);
    if (v.messages.length) {
      addMessages(v.messages);
      cursor.current = v.messages[v.messages.length - 1]!.at; // cursor only advances from polls, never from broadcasts
    }
  }, [matchId, addMessages]);

  useEffect(() => { load(); }, [load]);

  // Poll: slow when Realtime is connected (reconciliation), faster when it is not.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, live ? 20_000 : 4_000);
    return () => clearInterval(t);
  }, [load, live]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  // Realtime: private broadcast channel, only the two members are authorised to listen.
  useEffect(() => {
    const supabase = createBrowserSupabase();
    let channel: RealtimeChannel | null = null; let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      if (cancelled) return;
      channel = supabase.channel(`match:${matchId}`, { config: { private: true } })
        .on('broadcast', { event: 'msg' }, ({ payload }) => addMessages([payload as Msg]))
        .on('broadcast', { event: 'state' }, () => { load(); })
        .subscribe((status) => setLive(status === 'SUBSCRIBED'));
    })();
    return () => { cancelled = true; if (channel) supabase.removeChannel(channel); };
  }, [matchId, addMessages, load]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages.length]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true); setError(null);
    const { json } = await api(`/api/chat/${matchId}/send`, { body });
    setSending(false);
    if (json.ok) { setText(''); addMessages([json.message as unknown as Msg]); } else { setError(json.message ?? 'Could not send.'); load(); }
  }

  async function act(action: 'skip' | 'leave' | 'block' | 'keep' | 'reveal') {
    setError(null); setMenu(false); setConfirm(null);
    const { json } = await api(`/api/chat/${matchId}/action`, { action });
    if (!json.ok) { setError(json.message ?? 'Something went wrong.'); return; }
    if (action === 'skip' || action === 'leave' || action === 'block') { router.replace('/lobby'); router.refresh(); return; }
    await load();
  }

  async function rematch(kind: 'resume' | 'out') {
    await api('/api/session/checkin', { action: kind });
    router.replace('/lobby'); router.refresh();
  }

  if (missing) {
    return (
      <main className="mx-auto max-w-md px-5 pt-12">
        <div className="panel space-y-4"><p className="font-bold">This chat isn’t available.</p><Link className="btn-primary" href="/lobby">Back to lobby</Link></div>
      </main>
    );
  }
  if (!view) return <main className="mx-auto max-w-md px-5 pt-12"><div className="panel animate-pulse">Loading…</div></main>;

  const { match, profile } = view;
  const ended = match.state === 'ended';
  const remaining = formatRemaining(Date.parse(match.expiresAt) - now);

  return (
    <div className="mx-auto flex h-dvh w-full max-w-md flex-col">
      <header className="flex items-center gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/lobby" aria-label="Back to lobby" className="rounded-full bg-white/10 px-3 py-2 text-lg font-black">←</Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-black leading-tight">{match.otherAlias}</h1>
          <p className="text-xs font-semibold text-white/75">{ended ? 'Chat ended' : `${remaining}${match.state === 'extended' ? ' · kept' : ''}`}</p>
        </div>
        {!ended && <button className="rounded-full bg-white/10 px-4 py-2 text-sm font-extrabold" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>More</button>}
      </header>

      {menu && !ended && (
        <div className="mx-4 mb-2 space-y-2 rounded-3xl bg-white p-4 text-iu-950 shadow-xl">
          {(['skip', 'leave', 'block'] as const).map((a) => {
            const label = { skip: 'Skip, find someone new', leave: 'Leave and call it a night', block: 'Block this person' }[a];
            return confirm === a ? (
              <div key={a} className="flex gap-2">
                <button className="btn-primary flex-1" onClick={() => act(a)}>Yes, {a}</button>
                <button className="btn flex-1 bg-iu-100 text-iu-800" onClick={() => setConfirm(null)}>Cancel</button>
              </div>
            ) : (
              <button key={a} className="btn w-full justify-start bg-iu-50 text-iu-900" onClick={() => setConfirm(a)}>{label}</button>
            );
          })}
          <p className="text-xs text-iu-800/70">No explanation needed, and they won’t be told why.</p>
        </div>
      )}

      {!ended && (
        <div className="flex gap-2 px-4 pb-2">
          {match.state === 'open' && !match.iKeep && <button className="rounded-full bg-white/15 px-4 py-2 text-sm font-extrabold" onClick={() => act('keep')}>Keep going</button>}
          {match.state === 'open' && match.iKeep && <span className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold">Waiting for them to keep going</span>}
          {match.state === 'open' && !match.iKeep && match.theyKeep && <span className="self-center text-xs font-bold text-white/80">They’d like to keep going</span>}
          {match.reveal === 'none' && <button className="rounded-full bg-white/15 px-4 py-2 text-sm font-extrabold" onClick={() => act('reveal')}>Reveal</button>}
          {match.reveal === 'pending_mine' && <span className="rounded-full bg-white/10 px-4 py-2 text-sm font-bold">Reveal sent, waiting for them</span>}
          {match.reveal === 'pending_theirs' && <button className="rounded-full bg-coral px-4 py-2 text-sm font-extrabold" onClick={() => act('reveal')}>They tapped Reveal. Tap to reveal too</button>}
        </div>
      )}

      {profile && (
        <section className="mx-4 mb-2 rounded-3xl bg-white p-4 text-iu-950">
          <p className="text-xs font-bold text-iu-800/70">Revealed</p>
          <p className="text-xl font-black">{profile.firstName ?? 'They kept their name private'}</p>
          {profile.about && <p className="mt-1">{profile.about}</p>}
          <p className="mt-1 text-sm text-iu-800">
            {INTENTS.find((i) => i.id === profile.intent)?.label}
            {profile.interests.length > 0 && ` · ${profile.interests.map((id) => INTERESTS.find((i) => i.id === id)?.label ?? id).join(', ')}`}
          </p>
        </section>
      )}

      <div role="log" aria-live="polite" className="flex-1 space-y-2 overflow-y-auto px-4 py-2">
        {messages.length === 0 && !ended && <p className="py-8 text-center font-semibold text-white/80">Say hi to {match.otherAlias}.</p>}
        {messages.map((m) => {
          const mine = m.side === match.side;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <p className={`max-w-[82%] whitespace-pre-wrap break-words px-4 py-2.5 text-base font-semibold shadow ${mine ? 'rounded-3xl rounded-br-md bg-white text-iu-900' : 'rounded-3xl rounded-bl-md bg-iu-950/60 text-white'}`}>{m.text}</p>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {ended ? (
        <div className="space-y-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <p className="rounded-2xl bg-white/10 px-4 py-3 font-bold">{ENDED_TEXT[match.ended?.reason ?? 'leave']} No pressure.</p>
          <button className="btn-light w-full" onClick={() => rematch('resume')}>Find a new match</button>
          <button className="btn-ghost w-full" onClick={() => rematch('out')}>I’m done for tonight</button>
        </div>
      ) : (
        <form onSubmit={send} className="px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
          {error && <p role="alert" className="mb-2 rounded-xl bg-coral px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex items-end gap-2">
            <label htmlFor="msg" className="sr-only">Message</label>
            <textarea id="msg" rows={1} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Type a message" className="field max-h-32 min-h-12 flex-1 resize-none rounded-3xl !py-3 text-base" />
            <button className="btn-light h-12 shrink-0" disabled={!text.trim() || sending}>Send</button>
          </div>
          {text.length > MAX - 80 && <p className="mt-1 text-right text-xs font-bold text-white/80">{MAX - text.length} left</p>}
        </form>
      )}
    </div>
  );
}
