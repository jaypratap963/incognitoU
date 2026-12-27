import { requireAdmin } from '@/lib/auth/requireAdmin';
import { createAdminClient } from '@/lib/supabase/admin';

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

      <p className="text-sm text-white/70">Stage 1 admin: counts and audit log only. Reports queue, strikes, ratio and appeals arrive in later stages.</p>
    </div>
  );
}
