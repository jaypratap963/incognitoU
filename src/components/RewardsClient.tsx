'use client';
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Gift, Share2, Sparkles } from 'lucide-react';
import { ScratchCard } from './ScratchCard';

interface Card {
  id: string; state: string; kind: string | null; amount: number | null; perk: string | null; perkValue: number | null;
  createdAt: string; claimedAt: string | null; paidAt: string | null;
}
interface Data {
  code: string; invited: number; qualified: number; prizeRange: { min: number; max: number };
  perks: { queueBoostMinutes: number; trustedCredits: number; badges: string[] };
  cards: Card[];
}

const perkText = (perk: string | null, v: number | null) =>
  perk === 'queue_boost' ? `+${v} min queue priority` : perk === 'trusted_mode' ? `${v} trusted-only sessions` : 'Supporter badge';

function ClaimForm({ card, onDone }: { card: Card; onDone: () => void }) {
  const [upi, setUpi] = useState(''); const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    const res = await fetch('/api/rewards/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardId: card.id, upi, upiConfirm: again }) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    setBusy(false);
    if (j.ok) onDone(); else setError(j.message ?? 'Something went wrong.');
  }
  return (
    <form onSubmit={submit} className="space-y-3 border-t border-line pt-4" noValidate>
      <p className="font-bold">You won ₹{card.amount}! Enter your UPI ID to get paid.</p>
      <div><label className="label" htmlFor={`u${card.id}`}>UPI ID</label><input id={`u${card.id}`} className="field" placeholder="name@bank" autoCapitalize="none" autoCorrect="off" value={upi} onChange={(e) => setUpi(e.target.value)} /></div>
      <div><label className="label" htmlFor={`v${card.id}`}>Type it again</label><input id={`v${card.id}`} className="field" autoCapitalize="none" autoCorrect="off" value={again} onChange={(e) => setAgain(e.target.value)} /></div>
      <p className="text-xs muted">Double-check it: money sent to a wrong ID can’t be recovered. We aim to pay within 24 hours.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || !upi || !again}>{busy ? 'Saving…' : 'Claim ₹' + card.amount}</button>
    </form>
  );
}

export function RewardsClient() {
  const [data, setData] = useState<Data | null>(null);
  const [copied, setCopied] = useState(false);
  const load = useCallback(async () => { const j = await fetch('/api/rewards').then((r) => r.json()).catch(() => null); if (j?.ok) setData(j as Data); }, []);
  useEffect(() => { load(); }, [load]);

  if (!data) return <div className="space-y-4" aria-busy="true"><div className="h-9 w-40 animate-pulse rounded-lg bg-line" /><div className="h-40 animate-pulse rounded-2xl bg-line" /></div>;

  const link = typeof window === 'undefined' ? '' : `${window.location.origin}/signup?ref=${data.code}`;
  const message = `Join me on incognitoU, anonymous chats for students. Use my code ${data.code}: ${link}`;
  async function share() {
    if (navigator.share) { try { await navigator.share({ text: message }); return; } catch { /* cancelled */ } }
    await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 2000);
  }

  async function scratch(c: Card) {
    await fetch('/api/rewards/scratch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardId: c.id }) });
    await load();
  }

  const active = data.cards.filter((c) => c.state !== 'paid' && !(c.state === 'scratched' && c.kind === 'perk'));
  const history = data.cards.filter((c) => !active.includes(c));

  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-extrabold">Rewards</h1>

      <section className="card space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Gift size={20} className="text-iu-700" aria-hidden="true" />Invite friends</h2>
        <p className="muted">Share your code. When a friend you invited has had two good chats and a week has passed with no reports, you get a scratch card (prizes ₹{data.prizeRange.min} to ₹{data.prizeRange.max}, or a perk).</p>
        <div className="flex items-center justify-between rounded-xl border border-dashed border-iu-300 bg-iu-50 px-4 py-3">
          <span className="font-display text-3xl font-extrabold tracking-[0.2em] text-iu-800">{data.code}</span>
          <button className="btn-secondary !min-h-10 !px-3" onClick={() => navigator.clipboard.writeText(data.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })} aria-label="Copy code">{copied ? <Check size={18} /> : <Copy size={18} />}</button>
        </div>
        <button className="btn-primary w-full" onClick={share}><Share2 size={18} aria-hidden="true" />Share invite</button>
        <p className="text-sm muted">{data.invited} joined with your code · {data.qualified} qualified. Rewards are limited each week; see the Terms.</p>
      </section>

      {(data.perks.queueBoostMinutes > 0 || data.perks.trustedCredits > 0 || data.perks.badges.length > 0) && (
        <section className="card space-y-2">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Sparkles size={20} className="text-iu-700" aria-hidden="true" />Your perks</h2>
          <ul className="flex flex-wrap gap-2">
            {data.perks.queueBoostMinutes > 0 && <li className="chip">+{data.perks.queueBoostMinutes} min queue priority</li>}
            {data.perks.trustedCredits > 0 && <li className="chip">{data.perks.trustedCredits} trusted-only sessions</li>}
            {data.perks.badges.map((b) => <li key={b} className="chip capitalize">{b} badge</li>)}
          </ul>
        </section>
      )}

      {active.map((c) => (
        <section key={c.id} className="space-y-3">
          {c.state === 'unscratched' && (
            <ScratchCard onReveal={() => scratch(c)}><p className="font-display text-xl font-extrabold text-iu-800">Scratch card ready</p></ScratchCard>
          )}
          {c.state === 'scratched' && c.kind === 'cash' && (
            <div className="card"><ClaimForm card={c} onDone={load} /></div>
          )}
          {c.state === 'claimed' && (
            <div className="card"><p className="font-bold">₹{c.amount}: payout in progress</p><p className="text-sm muted">We aim to pay within 24 hours of your claim.</p></div>
          )}
        </section>
      ))}

      {history.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ink/50">History</h2>
          <ul className="space-y-2">
            {history.map((c) => (
              <li key={c.id} className="card !p-4 flex items-center justify-between">
                <span className="font-semibold">{c.kind === 'cash' ? `₹${c.amount}` : perkText(c.perk, c.perkValue)}</span>
                <span className="text-xs font-semibold muted">{c.state === 'paid' ? 'Paid' : 'Applied'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.cards.length === 0 && <p className="text-center text-sm muted">No scratch cards yet. They appear after your invited friends qualify.</p>}
    </div>
  );
}
