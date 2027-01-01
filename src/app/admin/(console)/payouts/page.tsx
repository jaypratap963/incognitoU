import { requireAdmin } from '@/lib/auth/requireAdmin';
import { createAdminClient } from '@/lib/supabase/admin';
import { openText } from '@/lib/crypto/vault';
import { PayoutRow } from '@/components/AdminActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Payouts · Admin' };

export default async function PayoutsPage() {
  const admin = await requireAdmin();
  const db = createAdminClient();
  const { data: queue } = await db.from('reward_cards').select('id,user_id,amount,claimed_at,upi_enc').eq('state', 'claimed').order('claimed_at', { ascending: true });
  const { data: paid } = await db.from('reward_cards').select('id,amount,paid_at,payout_ref').eq('state', 'paid').order('paid_at', { ascending: false }).limit(15);
  if ((queue ?? []).length) await db.from('audit_log').insert({ actor: admin.id, action: 'payout.view', target: null });
  const { data: us } = (queue ?? []).length ? await db.from('users').select('id,alias').in('id', (queue ?? []).map((q) => q.user_id as string)) : { data: [] };
  const alias = new Map((us ?? []).map((u) => [u.id as string, u.alias as string]));
  const total = (queue ?? []).reduce((s, q) => s + (q.amount as number), 0);

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-extrabold">Payouts</h1>
      <p className="muted">Pay within 24 hours of the claim from your payout account, then mark each one paid. UPI IDs are erased when you do.</p>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">Waiting ({(queue ?? []).length}) · ₹{total}</h2>
        {(queue ?? []).length === 0 && <p className="card text-center muted">Nothing to pay.</p>}
        {(queue ?? []).map((q) => {
          let upi = '?'; try { upi = openText('upi', q.id as string, q.upi_enc as string); } catch { /* keep placeholder */ }
          const due = Date.parse(q.claimed_at as string) + 24 * 3_600_000;
          const late = Date.now() > due;
          return (
            <div key={q.id as string} className={`card space-y-2 ${late ? '!border-rose-300 !bg-rose-50' : ''}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xl font-extrabold">₹{q.amount as number} <span className="text-base font-semibold muted">to {alias.get(q.user_id as string) ?? '?'}</span></p>
                <p className={`text-sm font-semibold ${late ? 'text-rose-700' : 'muted'}`}>{late ? 'Overdue' : 'Due'} {new Date(due).toISOString().slice(0, 16).replace('T', ' ')} UTC</p>
              </div>
              <p className="font-mono text-sm">{upi}</p>
              <PayoutRow id={q.id as string} upi={upi} />
            </div>
          );
        })}
      </section>
      <section>
        <h2 className="mb-2 text-lg font-bold">Recently paid</h2>
        <ul className="space-y-1 text-sm">{(paid ?? []).map((p) => <li key={p.id as string}>₹{p.amount as number} · {String(p.paid_at).slice(0, 16).replace('T', ' ')} UTC {p.payout_ref ? `· ${p.payout_ref}` : ''}</li>)}</ul>
      </section>
    </div>
  );
}
