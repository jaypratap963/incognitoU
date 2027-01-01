'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

async function send(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; result?: Record<string, unknown> };
}

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function run(url: string, body: unknown, okText = 'Done.') {
    setBusy(true); setMsg(null);
    const j = await send(url, body);
    setBusy(false); setMsg(j.ok ? okText : j.message ?? 'Failed.');
    if (j.ok) router.refresh();
    return j.ok === true;
  }
  return { busy, msg, run };
}
const Msg = ({ text }: { text: string | null }) => (text ? <p role="status" className="text-sm font-semibold text-iu-800">{text}</p> : null);

export function ButtonAction({ url, body, label, variant = 'secondary', confirmText }: { url: string; body: unknown; label: string; variant?: 'primary' | 'secondary' | 'danger'; confirmText?: string }) {
  const { busy, msg, run } = useAction();
  return (
    <span className="inline-flex flex-col gap-1">
      <button className={`btn-${variant} !min-h-9 !px-3 !text-sm`} disabled={busy} onClick={() => { if (!confirmText || window.confirm(confirmText)) run(url, body); }}>{label}</button>
      <Msg text={msg} />
    </span>
  );
}

const STRIKES = [['auto', 'Next step on the ladder'], ['warn', 'Warning'], ['suspend3', 'Suspend 3 days'], ['suspend30', 'Suspend 30 days'], ['ban', 'Permanent ban']] as const;

export function StrikeForm({ url, defaultAction = 'auto', needsReason, extra }: { url: string; defaultAction?: string; needsReason?: boolean; extra?: Record<string, unknown> }) {
  const { busy, msg, run } = useAction();
  const [action, setAction] = useState(defaultAction);
  const [reason, setReason] = useState('');
  const [severity, setSeverity] = useState<'normal' | 'high'>('normal');
  return (
    <div className="space-y-3">
      <select className="field" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Action">{STRIKES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <input className="field" placeholder={needsReason ? 'Reason (shown in the audit log)' : 'Note (optional)'} value={reason} onChange={(e) => setReason(e.target.value)} />
      {needsReason && (
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-iu-700" checked={severity === 'high'} onChange={(e) => setSeverity(e.target.checked ? 'high' : 'normal')} />High severity (skips the ladder)</label>
      )}
      <button className="btn-danger w-full" disabled={busy || (needsReason && reason.trim().length < 3)} onClick={() => {
        if (window.confirm(`Apply: ${STRIKES.find((s) => s[0] === action)?.[1]}?`)) run(url, needsReason ? { action: 'strike', strikeAction: action, reason, severity } : { action: 'strike', strikeAction: action, note: reason || undefined, ...extra }, 'Action applied.');
      }}>Apply</button>
      <Msg text={msg} />
    </div>
  );
}

export function NoteAction({ url, actions }: { url: string; actions: { action: string; label: string; variant?: 'primary' | 'secondary' | 'danger' }[] }) {
  const { busy, msg, run } = useAction();
  const [note, setNote] = useState('');
  return (
    <div className="space-y-2">
      <input className="field" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex flex-wrap gap-2">{actions.map((a) => <button key={a.action} className={`btn-${a.variant ?? 'secondary'} !min-h-9 !px-3 !text-sm`} disabled={busy} onClick={() => run(url, { action: a.action, note: note || undefined })}>{a.label}</button>)}</div>
      <Msg text={msg} />
    </div>
  );
}

export function PayoutRow({ id, upi }: { id: string; upi: string }) {
  const { busy, msg, run } = useAction();
  const [ref, setRef] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button className="btn-secondary !min-h-9 !px-3 !text-sm" onClick={() => navigator.clipboard.writeText(upi)}>Copy UPI</button>
      <input className="field !w-44 !py-1.5 text-sm" placeholder="UTR / ref (optional)" value={ref} onChange={(e) => setRef(e.target.value)} />
      <button className="btn-primary !min-h-9 !px-3 !text-sm" disabled={busy} onClick={() => window.confirm('Mark this payout as paid? The UPI ID will be erased.') && run(`/api/admin/payouts/${id}`, { action: 'paid', ref: ref || undefined })}>Mark paid</button>
      <Msg text={msg} />
    </div>
  );
}

export function RewardsForm({ budget, maxCash, table }: { budget: number; maxCash: number; table: { amount: number; weight: number }[] }) {
  const { busy, msg, run } = useAction();
  const [b, setB] = useState(budget); const [m, setM] = useState(maxCash);
  const [rows, setRows] = useState(table);
  const total = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);
  const ev = total > 0 ? rows.reduce((s, r) => s + ((Number(r.amount) || 0) * (Number(r.weight) || 0)) / total, 0) : 0;
  const upd = (i: number, k: 'amount' | 'weight', v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: Number(v) } : x)));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="wb">Weekly cash budget (₹)</label><input id="wb" type="number" min={0} className="field" value={b} onChange={(e) => setB(Number(e.target.value))} /></div>
        <div><label className="label" htmlFor="mc">Max cash cards per person</label><input id="mc" type="number" min={0} className="field" value={m} onChange={(e) => setM(Number(e.target.value))} /></div>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-ink/60"><th className="pb-2">Prize (₹)</th><th>Weight</th><th>Chance</th><th /></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i}>
            <td className="pr-2"><input type="number" min={1} className="field !py-1.5" value={r.amount} onChange={(e) => upd(i, 'amount', e.target.value)} aria-label="Amount" /></td>
            <td className="pr-2"><input type="number" min={0} step="0.1" className="field !py-1.5" value={r.weight} onChange={(e) => upd(i, 'weight', e.target.value)} aria-label="Weight" /></td>
            <td className="pr-2 font-semibold">{total > 0 ? ((r.weight / total) * 100).toFixed(2) : 0}%</td>
            <td><button className="btn-ghost !min-h-8 !px-2" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove prize">✕</button></td>
          </tr>))}</tbody>
      </table>
      <div className="flex items-center justify-between">
        <button className="btn-secondary !min-h-9 !px-3 !text-sm" onClick={() => setRows([...rows, { amount: 10, weight: 1 }])}>Add prize</button>
        <p className="text-sm font-semibold">Average cash per card: ₹{ev.toFixed(2)} · about {ev > 0 ? Math.floor(b / ev) : 0} cards/week</p>
      </div>
      <button className="btn-primary" disabled={busy} onClick={() => run('/api/admin/rewards', { weeklyBudget: b, maxCashCards: m, prizeTable: rows }, 'Saved.')}>Save</button>
      <Msg text={msg} />
    </div>
  );
}

export function FilterForm() {
  const { busy, msg, run } = useAction();
  const [term, setTerm] = useState(''); const [category, setCategory] = useState('abuse');
  const [mode, setMode] = useState('block'); const [severity, setSeverity] = useState('normal');
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto]">
      <input className="field" placeholder="Word or phrase" value={term} onChange={(e) => setTerm(e.target.value)} />
      <select className="field" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">{['abuse', 'sexual', 'threat', 'reveal_pressure', 'slur'].map((c) => <option key={c}>{c}</option>)}</select>
      <select className="field" value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Mode"><option value="block">Block message</option><option value="flag">Deliver + flag</option></select>
      <select className="field" value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity"><option>normal</option><option>high</option></select>
      <button className="btn-primary" disabled={busy || term.trim().length < 3} onClick={async () => { if (await run('/api/admin/filters', { action: 'add', term, category, mode, severity }, 'Added.')) setTerm(''); }}>Add</button>
      <div className="sm:col-span-5"><Msg text={msg} /></div>
    </div>
  );
}

export function BadgeForm({ url }: { url: string }) {
  const { busy, msg, run } = useAction();
  const [badge, setBadge] = useState('founding');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input className="field !w-40 !py-1.5" value={badge} onChange={(e) => setBadge(e.target.value)} aria-label="Badge" />
      <button className="btn-secondary !min-h-9 !px-3 !text-sm" disabled={busy} onClick={() => run(url, { action: 'badge_add', badge })}>Add badge</button>
      <button className="btn-ghost !min-h-9 !px-3 !text-sm" disabled={busy} onClick={() => run(url, { action: 'badge_remove', badge })}>Remove</button>
      <Msg text={msg} />
    </div>
  );
}
