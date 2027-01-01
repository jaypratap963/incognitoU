'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, HeartHandshake, MessageCircle } from 'lucide-react';
import { formatRemaining } from '@/lib/domain/reveal';

interface Data {
  active: { id: string; expiresAt: string; state: string; alias: string } | null;
  requests: { id: string; alias: string; expiresAt: string }[];
  recent: { id: string; alias: string; endedAt: string }[];
}

export function ChatsClient() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const j = await fetch('/api/chats').then((r) => r.json()).catch(() => null);
    if (j?.ok) setData(j as Data);
  }, []);
  useEffect(() => { load(); const t = setInterval(load, 20_000); return () => clearInterval(t); }, [load]);

  async function answer(matchId: string, action: 'accept' | 'decline') {
    setBusy(matchId); setError(null);
    const res = await fetch('/api/chats/keep', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId, action }) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    setBusy(null);
    if (!j.ok) { setError(j.message ?? 'Something went wrong.'); await load(); return; }
    if (action === 'accept') router.push(`/chat/${matchId}`); else await load();
  }

  if (!data) return <div className="space-y-4" aria-busy="true"><div className="h-9 w-32 animate-pulse rounded-lg bg-line" /><div className="h-28 animate-pulse rounded-2xl bg-line" /></div>;
  const empty = !data.active && data.requests.length === 0 && data.recent.length === 0;

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold">Chats</h1>
      {error && <p role="alert" className="error">{error}</p>}

      {data.requests.map((r) => (
        <section key={r.id} className="card space-y-3 !border-iu-200 !bg-iu-50">
          <p className="flex items-center gap-2 font-bold"><HeartHandshake size={20} className="text-iu-700" aria-hidden="true" />{r.alias} wants to keep going</p>
          <p className="text-sm muted">Yesterday’s chat ended, but they’d like to continue. Are you in? Open for {formatRemaining(Date.parse(r.expiresAt) - Date.now()).replace(' left', '')}.</p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={busy === r.id} onClick={() => answer(r.id, 'accept')}>Keep going</button>
            <button className="btn-secondary flex-1" disabled={busy === r.id} onClick={() => answer(r.id, 'decline')}>Not now</button>
          </div>
          <p className="text-xs muted">If you say “Not now”, they won’t be told.</p>
        </section>
      ))}

      {data.active && (
        <section>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink/50">Active</h2>
          <Link href={`/chat/${data.active.id}`} className="card flex items-center gap-3 hover:bg-iu-50">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-iu-100 font-bold text-iu-800">{data.active.alias.split(' ').map((w) => w[0]).join('')}</span>
            <div className="min-w-0 flex-1"><p className="font-bold">{data.active.alias}</p><p className="text-sm muted">{formatRemaining(Date.parse(data.active.expiresAt) - Date.now())}{data.active.state === 'extended' ? ' · kept' : ''}</p></div>
            <ChevronRight className="text-ink/40" aria-hidden="true" />
          </Link>
        </section>
      )}

      {data.recent.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink/50">Recent</h2>
          <ul className="space-y-2">
            {data.recent.map((r) => (
              <li key={r.id}>
                <Link href={`/chat/${r.id}`} className="card flex items-center gap-3 !p-4 hover:bg-iu-50">
                  <MessageCircle size={20} className="text-ink/40" aria-hidden="true" />
                  <span className="flex-1 font-semibold">{r.alias}</span>
                  <span className="text-xs muted">ended</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs muted">Messages disappear 72 hours after they’re sent.</p>
        </section>
      )}

      {empty && (
        <div className="card text-center">
          <MessageCircle size={36} className="mx-auto text-iu-300" aria-hidden="true" />
          <p className="mt-3 font-bold">No chats yet</p>
          <p className="mt-1 text-sm muted">Check in at the next session and your matches will show up here.</p>
          <Link href="/home" className="btn-primary mt-4">Go to Home</Link>
        </div>
      )}
    </div>
  );
}
