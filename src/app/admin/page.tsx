import { requireAdmin } from '@/lib/auth/requireAdmin';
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
  const admin = await requireAdmin();
  const db = createAdminClient();

  // Every admin dashboard view is audited.
  await db.from('audit_log').insert({ actor: admin.id, action: 'admin.dashboard.view', target: null });

  const [users, onboarded, suspended, banned, testUsers] = await Promise.all([
    count('users'),
    count('users', (q) => q.not('onboarded_at', 'is', null)),
    count('users', (q) => q.eq('status', 'suspended')),
    count('users', (q) => q.eq('status', 'banned')),
    count('users', (q) => q.eq('is_test', true)),
  ]);
  const { data: audit } = await db.from('audit_log').select('id,actor,action,target,created_at').order('id', { ascending: false }).limit(15);

  const session = await getCheckinSession(db);
  let live: { girls: number; boysAdmitted: number; boysWaiting: number; others: number; max: number; chats: number } | null = null;
  if (session) {
    const { data: rows } = await db.from('session_checkins').select('state,users(gender)').eq('session_id', session.id).neq('state', 'left');
    const g = (r: { users: unknown }) => (r.users as { gender: string } | null)?.gender;
    const list = (rows ?? []) as { state: string; users: unknown }[];
    const girls = list.filter((r) => g(r) === 'f').length;
    const { count: chats } = await db.from('matches').select('*', { count: 'exact', head: true }).in('state', ['open', 'extended']).gt('expires_at', new Date().toISOString());
    live = {
      girls,
      boysAdmitted: list.filter((r) => g(r) === 'm' && (r.state === 'admitted' || r.state === 'in_chat')).length,
      boysWaiting: list.filter((r) => g(r) === 'm' && r.state === 'waiting').length,
      others: list.filter((r) => g(r) === 'other').length,
      max: boysAdmittedMax(girls, Number(session.boy_quota_ratio)),
      chats: chats ?? 0,
    };
  }

  const stats: [string, number][] = [['Members', users], ['Onboarded', onboarded], ['Suspended', suspended], ['Banned', banned]];

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-4xl font-black">Admin</h1>
        <form action="/api/auth/signout" method="post"><button className="btn-ghost">Sign out</button></form>
      </div>

      {testUsers > 0 && (
        <p role="alert" className="rounded-2xl bg-coral px-4 py-3 font-extrabold">
          {testUsers} seeded test user(s) exist. This must be 0 in production (run npm run seed:purge).
        </p>
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map(([label, n]) => (
          <div key={label} className="panel !p-4">
            <p className="text-sm font-bold text-iu-800/80">{label}</p>
            <p className="text-4xl font-black">{n}</p>
          </div>
        ))}
      </section>

      <section className="panel space-y-4">
        <h2 className="text-xl font-extrabold">Session</h2>
        {session && live ? (
          <>
            <p className="font-bold text-iu-800">
              {new Date(session.starts_at).toISOString().slice(0, 16).replace('T', ' ')} UTC, ratio cap {Number(session.boy_quota_ratio)}
            </p>
            <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
              {([['Girls checked in', live.girls], ['Boys admitted', `${live.boysAdmitted} / ${live.max} max`], ['Boys waiting', live.boysWaiting],
                 ['Non-binary', live.others], ['Active chats', live.chats],
                 ['Live ratio (boys:girls)', live.girls ? (live.boysAdmitted / live.girls).toFixed(2) : 'n/a']] as [string, string | number][]).map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-iu-50 p-3"><dt className="font-bold text-iu-800/70">{k}</dt><dd className="text-2xl font-black">{v}</dd></div>
              ))}
            </dl>
          </>
        ) : <p className="font-semibold text-iu-800">No session open for check-in right now.</p>}
        <AdminSessionTools />
      </section>

      <section className="panel">
        <h2 className="text-xl font-extrabold">Audit log (latest 15)</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-iu-800/70"><th className="py-1 pr-3">When (UTC)</th><th className="pr-3">Action</th><th>Actor</th></tr></thead>
            <tbody>
              {(audit ?? []).map((r) => (
                <tr key={r.id as number} className="border-t border-iu-100">
                  <td className="py-1.5 pr-3 whitespace-nowrap">{new Date(r.created_at as string).toISOString().slice(0, 19).replace('T', ' ')}</td>
                  <td className="pr-3 font-bold">{r.action as string}</td>
                  <td className="font-mono text-xs">{((r.actor as string | null) ?? '-').slice(0, 8)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-sm text-white/70">Reports queue, strikes, ratio auto-pause and appeals arrive in Stage 3.</p>
    </div>
  );
}
