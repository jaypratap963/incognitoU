import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Audit log · Admin' };
const PAGE = 100;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const page = Math.max(0, Number((await searchParams).page ?? 0) || 0);
  const { data } = await createAdminClient().from('audit_log').select('id,actor,action,target,created_at').order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Audit log</h1>
      <div className="card overflow-x-auto !p-0"><table className="w-full text-left text-sm">
        <thead className="border-b border-line text-ink/60"><tr><th className="p-3">When (UTC)</th><th>Action</th><th>Target</th><th>Actor</th></tr></thead>
        <tbody>{(data ?? []).map((r) => (
          <tr key={r.id as number} className="border-b border-line last:border-0"><td className="whitespace-nowrap p-3">{String(r.created_at).slice(0, 19).replace('T', ' ')}</td><td className="font-semibold">{r.action as string}</td>
            <td className="max-w-[16rem] truncate font-mono text-xs">{(r.target as string | null) ?? '-'}</td><td className="font-mono text-xs">{((r.actor as string | null) ?? 'system').slice(0, 8)}</td></tr>))}</tbody></table></div>
      <div className="flex gap-3">{page > 0 && <Link className="btn-secondary" href={`/admin/audit?page=${page - 1}`}>Newer</Link>}{(data ?? []).length === PAGE && <Link className="btn-secondary" href={`/admin/audit?page=${page + 1}`}>Older</Link>}</div>
    </div>
  );
}
