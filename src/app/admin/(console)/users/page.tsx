import Link from 'next/link';
import { serverEnv } from '@/lib/config/env';
import { hashEmail } from '@/lib/crypto/emailHash';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Users · Admin' };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? '').trim();
  const db = createAdminClient();
  let query = db.from('users').select('id,alias,status,created_at,onboarded_at,verified_girl,is_test').order('created_at', { ascending: false }).limit(30);
  if (q.includes('@')) {
    try { query = query.eq('email_hash', hashEmail(q, serverEnv().EMAIL_PEPPER)); } catch { /* invalid email: falls through to an empty result */ }
  } else if (q) query = query.ilike('alias', `%${q.replace(/[%_]/g, '')}%`);
  const { data } = await query;

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Users</h1>
      <form className="flex gap-2"><input name="q" defaultValue={q} className="field" placeholder="Search by alias, or paste a full email" /><button className="btn-primary">Search</button></form>
      <div className="card overflow-x-auto !p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-ink/60"><tr><th className="p-3">Alias</th><th>Status</th><th>Joined</th><th>Flags</th></tr></thead>
          <tbody>
            {(data ?? []).map((u) => (
              <tr key={u.id as string} className="border-b border-line last:border-0 hover:bg-iu-50/50">
                <td className="p-3"><Link className="font-semibold text-iu-700 underline" href={`/admin/users/${u.id}`}>{u.alias as string}</Link></td>
                <td className="capitalize">{u.status as string}</td>
                <td>{new Date(u.created_at as string).toISOString().slice(0, 10)}</td>
                <td className="text-xs">{u.verified_girl ? 'verified ' : ''}{u.is_test ? 'TEST ' : ''}{u.onboarded_at ? '' : 'not onboarded'}</td>
              </tr>
            ))}
            {(data ?? []).length === 0 && <tr><td colSpan={4} className="p-6 text-center muted">No users found.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-sm muted">Opening a user shows their email and profile and is recorded in the audit log.</p>
    </div>
  );
}
