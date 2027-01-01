import { createAdminClient } from '@/lib/supabase/admin';
import { getConfig } from '@/lib/rewards/service';
import { weekStartIst } from '@/lib/domain/rewards';
import { RewardsForm } from '@/components/AdminActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Rewards · Admin' };

export default async function AdminRewards() {
  const db = createAdminClient();
  const cfg = await getConfig(db);
  const week = weekStartIst(new Date()).toISOString();
  const [{ data: cash }, { count: perks }, { count: refs }, { count: qual }] = await Promise.all([
    db.from('reward_cards').select('amount').eq('kind', 'cash').gte('created_at', week),
    db.from('reward_cards').select('*', { count: 'exact', head: true }).eq('kind', 'perk').gte('created_at', week),
    db.from('referrals').select('*', { count: 'exact', head: true }),
    db.from('referrals').select('*', { count: 'exact', head: true }).not('qualified_at', 'is', null),
  ]);
  const spent = (cash ?? []).reduce((s, c) => s + (c.amount as number), 0);
  const stats: [string, string][] = [['Cash committed this week', `₹${spent} of ₹${cfg.weekly_budget}`], ['Cash cards this week', String((cash ?? []).length)], ['Perk cards this week', String(perks ?? 0)], ['Referrals (qualified / all)', `${qual ?? 0} / ${refs ?? 0}`]];
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Rewards</h1>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">{stats.map(([k, v]) => <div key={k} className="card !p-4"><p className="text-sm font-semibold muted">{k}</p><p className="text-xl font-extrabold">{v}</p></div>)}</section>
      <section className="card space-y-4">
        <h2 className="text-lg font-bold">Prize table</h2>
        <p className="text-sm muted">The Terms page shows these chances live, so changes apply to the next card issued. When the weekly budget is used up, new cards become perks.</p>
        <RewardsForm budget={cfg.weekly_budget} maxCash={cfg.max_cash_cards_per_user} table={cfg.prize_table} />
      </section>
    </div>
  );
}
