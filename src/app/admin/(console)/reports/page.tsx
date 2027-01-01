import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reports · Admin' };

export default async function ReportsPage() {
  const db = createAdminClient();
  const [{ data: open }, { data: done }] = await Promise.all([
    db.from('reports').select('id,reason,severity,source,created_at,reported').eq('status', 'open').order('created_at', { ascending: true }),
    db.from('reports').select('id,reason,status,resolved_at,reported').neq('status', 'open').order('resolved_at', { ascending: false }).limit(15),
  ]);
  const ids = [...new Set([...(open ?? []), ...(done ?? [])].map((r) => r.reported as string))];
  const { data: us } = ids.length ? await db.from('users').select('id,alias').in('id', ids) : { data: [] };
  const alias = new Map((us ?? []).map((x) => [x.id as string, x.alias as string]));
  const sorted = [...(open ?? [])].sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high'));

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-extrabold">Reports</h1>
      <section>
        <h2 className="mb-2 text-lg font-bold">Open ({sorted.length})</h2>
        <div className="card overflow-x-auto !p-0"><table className="w-full text-left text-sm">
          <thead className="border-b border-line text-ink/60"><tr><th className="p-3">Severity</th><th>Reason</th><th>Reported</th><th>Source</th><th>Filed (UTC)</th></tr></thead>
          <tbody>{sorted.map((r) => (
            <tr key={r.id as string} className="border-b border-line last:border-0 hover:bg-iu-50/50">
              <td className="p-3">{r.severity === 'high' ? <span className="rounded-full bg-coral px-2.5 py-0.5 text-xs font-bold text-white">HIGH · same day</span> : 'normal'}</td>
              <td><Link className="font-semibold text-iu-700 underline" href={`/admin/reports/${r.id}`}>{String(r.reason).replace(/_/g, ' ')}</Link></td>
              <td>{alias.get(r.reported as string) ?? '?'}</td><td>{r.source as string}</td><td>{String(r.created_at).slice(0, 16).replace('T', ' ')}</td>
            </tr>))}
            {sorted.length === 0 && <tr><td colSpan={5} className="p-6 text-center muted">Nothing waiting. 🎉</td></tr>}</tbody></table></div>
      </section>
      <section>
        <h2 className="mb-2 text-lg font-bold">Recently resolved</h2>
        <ul className="space-y-1 text-sm">{(done ?? []).map((r) => <li key={r.id as string}><Link className="text-iu-700 underline" href={`/admin/reports/${r.id}`}>{String(r.reason).replace(/_/g, ' ')}</Link> · {alias.get(r.reported as string) ?? '?'} · {r.status as string}</li>)}</ul>
      </section>
    </div>
  );
}
