import { createAdminClient } from '@/lib/supabase/admin';
import { ButtonAction, FilterForm } from '@/components/AdminActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Filters · Admin' };

export default async function FiltersPage() {
  const { data } = await createAdminClient().from('filter_terms').select('id,term,category,action,severity').order('category').order('term');
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Chat filters</h1>
      <p className="muted">Messages containing these words are blocked (or delivered and flagged). Spacing tricks and letter swaps are handled automatically. Links, phone numbers, emails and @handles are always blocked by code.</p>
      <section className="card space-y-3"><h2 className="text-lg font-bold">Add a term</h2><FilterForm /></section>
      <section className="card overflow-x-auto !p-0"><table className="w-full text-left text-sm">
        <thead className="border-b border-line text-ink/60"><tr><th className="p-3">Term</th><th>Category</th><th>Mode</th><th>Severity</th><th /></tr></thead>
        <tbody>{(data ?? []).map((t) => (
          <tr key={t.id as string} className="border-b border-line last:border-0"><td className="p-3 font-semibold">{t.term as string}</td><td>{t.category as string}</td><td>{t.action as string}</td>
            <td>{t.severity === 'high' ? <span className="font-bold text-rose-700">high</span> : 'normal'}</td>
            <td className="pr-3 text-right"><ButtonAction url="/api/admin/filters" body={{ action: 'remove', id: t.id }} label="Remove" confirmText={`Remove “${t.term}”?`} /></td></tr>))}</tbody></table></section>
    </div>
  );
}
