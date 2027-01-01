import { createAdminClient } from '@/lib/supabase/admin';
import { AdminSessionTools } from '@/components/AdminSessionTools';
import { getCheckinSession } from '@/lib/session/sessions';
import { boysAdmittedMax } from '@/lib/domain/quota';

export const dynamic = 'force-dynamic';

async function count(table: string, filter?: (q: any) => any): Promise<number> { // eslint-disable-line @typescript-eslint/no-explicit-any
  let q = createAdminClient().from(table).select('*', { count: 'exact', head: true });
  if (filter) q = filter(q);
  const { count: c } = await q;
  return c ?? 0;
}

export default async function AdminHome() {
  const db = createAdminClient();
  const [users, onboarded, suspended, banned, testUsers, openReports, highReports] = await Promise.all([
    count('users'), count('users', (q) => q.not('onboarded_at', 'is', null)), count('users', (q) => q.eq('status', 'suspended')),
    count('users', (q) => q.eq('status', 'banned')), count('users', (q) => q.eq('is_test', true)),
    count('reports', (q) => q.eq('status', 'open')), count('reports', (q) => q.eq('status', 'open').eq('severity', 'high')),
  ]);

  const session = await getCheckinSession(db);
  let live: { girls: number; boysAdmitted: number; boysWaiting: number; others: number; max: number; chats: number } | null = null;
  if (session) {
    const { data: rows } = await db.from('session_checkins').select('state,users(gender)').eq('session_id', session.id).neq('state', 'left');
    const g = (r: { users: unknown }) => (r.users as { gender: string } | null)?.gender;
    const list = (rows ?? []) as { state: string; users: unknown }[];
    const girls = list.filter((r) => g(r) === 'f').length;
    const { count: chats } = await db.from('matches').select('*', { count: 'exact', head: true }).in('state', ['open', 'extended']).gt('expires_at', new Date().toISOString());
    live = {
      girls, boysAdmitted: list.filter((r) => g(r) === 'm' && (r.state === 'admitted' || r.state === 'in_chat')).length,
      boysWaiting: list.filter((r) => g(r) === 'm' && r.state === 'waiting').length, others: list.filter((r) => g(r) === 'other').length,
      max: boysAdmittedMax(girls, Number(session.boy_quota_ratio)), chats: chats ?? 0,
    };
  }
  const stats: [string, number][] = [['Members', users], ['Onboarded', onboarded], ['Suspended', suspended], ['Banned', banned], ['Open reports', openReports], ['High severity', highReports]];

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-extrabold">Dashboard</h1>
      {testUsers > 0 && <p role="alert" className="error !text-base">{testUsers} seeded test user(s) exist. This must be 0 in production (run npm run seed:purge).</p>}
      {highReports > 0 && <p role="alert" className="error !text-base">{highReports} high-severity report(s) need same-day review.</p>}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {stats.map(([label, n]) => <div key={label} className="card !p-4"><p className="text-sm font-semibold muted">{label}</p><p className="font-display text-3xl font-extrabold">{n}</p></div>)}
      </section>

      <section className="card space-y-4">
        <h2 className="text-xl font-bold">Session</h2>
        {session && live ? (
          <>
            <p className="font-semibold text-iu-800">{new Date(session.starts_at).toISOString().slice(0, 16).replace('T', ' ')} UTC · ratio cap {Number(session.boy_quota_ratio)}</p>
            <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
              {([['Girls checked in', live.girls], ['Boys admitted', `${live.boysAdmitted} / ${live.max} max`], ['Boys waiting', live.boysWaiting], ['Non-binary', live.others], ['Active chats', live.chats], ['Live ratio (boys:girls)', live.girls ? (live.boysAdmitted / live.girls).toFixed(2) : 'n/a']] as [string, string | number][]).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-iu-50 p-3"><dt className="font-semibold muted">{k}</dt><dd className="text-2xl font-extrabold">{v}</dd></div>
              ))}
            </dl>
          </>
        ) : <p className="font-medium muted">No session open for check-in right now.</p>}
        <AdminSessionTools />
      </section>
    </div>
  );
}
