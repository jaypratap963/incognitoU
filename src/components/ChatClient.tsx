'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { ArrowLeft, EllipsisVertical, Flag, SendHorizontal } from 'lucide-react';
import { createBrowserSupabase } from '@/lib/supabase/browser';
import { formatRemaining } from '@/lib/domain/reveal';
import { INTERESTS, INTENTS } from '@/lib/domain/interests';
import { REPORT_REASONS } from '@/lib/domain/strikes';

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
  const [reporting, setReporting] = useState(false);
  const [reportDone, setReportDone] = useState<'normal' | 'high' | null>(null);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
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
    if (v.messages.length) { addMessages(v.messages); cursor.current = v.messages[v.messages.length - 1]!.at; } // cursor only advances from polls
  }, [matchId, addMessages]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, live ? 20_000 : 4_000);
    return () => clearInterval(t);
  }, [load, live]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  // Realtime: private broadcast channel; only the two members are authorised to listen. Polling is the fallback.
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
    if (action === 'skip' || action === 'leave' || action === 'block') { router.replace('/home'); router.refresh(); return; }
    await load();
  }

  async function report() {
    setError(null);
    const { json } = await api(`/api/chat/${matchId}/report`, { reason, details: details.trim() || undefined });
    if (!json.ok) { setError(json.message ?? 'Could not send the report.'); return; }
    setReportDone((json.severity as 'normal' | 'high') ?? 'normal');
  }

  async function rematch(kind: 'resume' | 'out') {
    await api('/api/session/checkin', { action: kind });
    router.replace('/home'); router.refresh();
  }

  if (missing) {
    return <main className="mx-auto max-w-md px-5 pt-16"><div className="card space-y-4"><p className="font-bold">This chat isn’t available.</p><Link className="btn-primary" href="/chats">Back to chats</Link></div></main>;
  }
  if (!view) return <main className="mx-auto max-w-md px-5 pt-16"><div className="h-40 animate-pulse rounded-2xl bg-line" aria-busy="true" /></main>;

  const { match, profile } = view;
  const ended = match.state === 'ended';
  const remaining = formatRemaining(Date.parse(match.expiresAt) - now);

  if (reportDone) {
    return (
      <main className="mx-auto max-w-md px-5 pt-16">
        <div className="card space-y-4">
          <h1 className="text-2xl font-extrabold">Thanks. We’ve got your report.</h1>
          <p className="muted">The chat has ended and you won’t be matched with them again. A reviewer will look at it{reportDone === 'high' ? ' today' : ''}.</p>
          <p className="notice"><strong>If you’re being threatened, blackmailed or stalked, that is a crime.</strong> You can go to the police, report at cybercrime.gov.in or call 1930, or contact your institution’s Internal Complaints Committee.</p>
          <Link href="/home" className="btn-primary w-full">Back to Home</Link>
        </div>
      </main>
    );
  }

  return (
    <div className="mx-auto flex h-dvh w-full max-w-md flex-col bg-iu-50/50 md:max-w-xl md:border-x md:border-line">
      <header className="flex items-center gap-3 border-b border-line bg-white px-3 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/chats" aria-label="Back to chats" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-iu-50"><ArrowLeft size={20} /></Link>
        <span className="grid h-10 w-10 place-items-center rounded-full bg-iu-100 text-sm font-bold text-iu-800">{match.otherAlias.split(' ').map((w) => w[0]).join('')}</span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-bold leading-tight">{match.otherAlias}</h1>
          <p className="text-xs muted">{ended ? 'Chat ended' : `${remaining}${match.state === 'extended' ? ' · kept' : ''}`}</p>
        </div>
        {!ended && <button aria-label="More options" aria-expanded={menu} onClick={() => setMenu((v) => !v)} className="grid h-10 w-10 place-items-center rounded-xl hover:bg-iu-50"><EllipsisVertical size={20} /></button>}
      </header>

      {menu && !ended && (
        <div className="space-y-2 border-b border-line bg-white p-3">
          {(['skip', 'leave', 'block'] as const).map((a) => {
            const label = { skip: 'Skip and find someone new', leave: 'Leave and call it a night', block: 'Block this person' }[a];
            return confirm === a ? (
              <div key={a} className="flex gap-2"><button className="btn-primary flex-1" onClick={() => act(a)}>Yes, {a}</button><button className="btn-secondary flex-1" onClick={() => setConfirm(null)}>Cancel</button></div>
            ) : <button key={a} className="btn-secondary w-full justify-start" onClick={() => setConfirm(a)}>{label}</button>;
          })}
          <button className="btn-secondary w-full justify-start !text-rose-700" onClick={() => { setMenu(false); setReporting(true); }}><Flag size={16} aria-hidden="true" />Report</button>
          <p className="text-xs muted">Skipping, leaving or blocking needs no explanation, and they won’t be told why.</p>
        </div>
      )}

      {reporting && (
        <div className="space-y-3 border-b border-line bg-white p-4">
          <h2 className="text-base font-bold">Report this chat</h2>
          <div className="space-y-1.5">
            {REPORT_REASONS.map((r) => (
              <label key={r.id} className={`flex cursor-pointer items-center rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${reason === r.id ? 'border-iu-600 bg-iu-50' : 'border-line'}`}>
                <input type="radio" name="reason" className="mr-3 h-4 w-4 accent-iu-700" checked={reason === r.id} onChange={() => setReason(r.id)} />{r.label}
              </label>
            ))}
          </div>
          <textarea className="field" rows={2} maxLength={500} placeholder="Anything else we should know? (optional)" value={details} onChange={(e) => setDetails(e.target.value)} />
          <p className="text-xs muted">Reporting ends the chat now and blocks them. We’ll review the last 30 messages.</p>
          <div className="flex gap-2"><button className="btn-primary flex-1" disabled={!reason} onClick={report}>Send report</button><button className="btn-secondary flex-1" onClick={() => setReporting(false)}>Cancel</button></div>
        </div>
      )}

      {!ended && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-white px-3 py-2">
          {match.state === 'open' && !match.iKeep && <button className="chip !border-iu-300 !text-iu-800" onClick={() => act('keep')}>Keep going</button>}
          {match.state === 'open' && match.iKeep && <span className="chip">Waiting for them to keep going</span>}
          {match.state === 'open' && !match.iKeep && match.theyKeep && <span className="text-xs font-semibold text-iu-700">They’d like to keep going</span>}
          {match.reveal === 'none' && <button className="chip !border-iu-300 !text-iu-800" onClick={() => act('reveal')}>Reveal</button>}
          {match.reveal === 'pending_mine' && <span className="chip">Reveal sent, waiting for them</span>}
          {match.reveal === 'pending_theirs' && <button className="chip chip-on" onClick={() => act('reveal')}>They tapped Reveal. Tap to reveal too</button>}
        </div>
      )}

      {profile && (
        <section className="mx-3 mt-3 rounded-2xl border border-iu-200 bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-iu-700">Revealed</p>
          <p className="text-xl font-extrabold">{profile.firstName ?? 'They kept their name private'}</p>
          {profile.about && <p className="mt-1">{profile.about}</p>}
          <p className="mt-1 text-sm muted">{INTENTS.find((i) => i.id === profile.intent)?.label}{profile.interests.length > 0 && ` · ${profile.interests.map((id) => INTERESTS.find((i) => i.id === id)?.label ?? id).join(', ')}`}</p>
        </section>
      )}

      <div role="log" aria-live="polite" className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {messages.length === 0 && !ended && <p className="py-10 text-center font-medium muted">Say hi to {match.otherAlias}.</p>}
        {messages.map((m) => {
          const mine = m.side === match.side;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <p className={`max-w-[82%] whitespace-pre-wrap break-words px-4 py-2.5 text-[15px] ${mine ? 'rounded-2xl rounded-br-md bg-iu-700 text-white' : 'rounded-2xl rounded-bl-md border border-line bg-white'}`}>{m.text}</p>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      {ended ? (
        <div className="space-y-2 border-t border-line bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <p className="notice">{ENDED_TEXT[match.ended?.reason ?? 'leave']} No pressure.</p>
          <button className="btn-primary w-full" onClick={() => rematch('resume')}>Find a new match</button>
          <button className="btn-secondary w-full" onClick={() => rematch('out')}>I’m done for tonight</button>
        </div>
      ) : (
        <form onSubmit={send} className="border-t border-line bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
          {error && <p role="alert" className="error mb-2">{error}</p>}
          <div className="flex items-end gap-2">
            <label htmlFor="msg" className="sr-only">Message</label>
            <textarea id="msg" rows={1} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Type a message" className="field max-h-32 min-h-11 flex-1 resize-none !rounded-2xl !py-2.5" />
            <button className="btn-primary !h-11 !w-11 !p-0" aria-label="Send" disabled={!text.trim() || sending}><SendHorizontal size={18} /></button>
          </div>
          {text.length > MAX - 80 && <p className="mt-1 text-right text-xs font-semibold muted">{MAX - text.length} left</p>}
        </form>
      )}
    </div>
  );
}
