import { requireAdmin } from '@/lib/auth/requireAdmin';
import { createAdminClient } from '@/lib/supabase/admin';
import { openText } from '@/lib/crypto/vault';
import { NoteAction } from '@/components/AdminActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Appeals · Admin' };

export default async function AppealsPage() {
  const admin = await requireAdmin();
  const db = createAdminClient();
  const { data } = await db.from('appeals').select('*').eq('status', 'open').order('created_at', { ascending: true });
  if ((data ?? []).length) await db.from('audit_log').insert({ actor: admin.id, action: 'appeal.view', target: null });
  const hashes = (data ?? []).map((a) => a.email_hash as string);
  const { data: us } = hashes.length ? await db.from('users').select('email_hash,alias,status').in('email_hash', hashes) : { data: [] };

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-extrabold">Appeals</h1>
      {(data ?? []).length === 0 && <p className="card text-center muted">No open appeals.</p>}
      {(data ?? []).map((a) => {
        let email = '?'; try { email = openText('email', a.id as string, a.email_enc as string); } catch { /* keep placeholder */ }
        const user = (us ?? []).find((u) => u.email_hash === a.email_hash);
        return (
          <section key={a.id as string} className="card space-y-3">
            <p className="text-sm muted">{String(a.created_at).slice(0, 16).replace('T', ' ')} UTC · {email} · {user ? `${user.alias} (${user.status})` : 'no matching account (may be a hash-only ban record)'}</p>
            <p className="whitespace-pre-wrap">{a.message as string}</p>
            <NoteAction url={`/api/admin/appeals/${a.id}`} actions={[{ action: 'approve', label: 'Approve and restore', variant: 'primary' }, { action: 'deny', label: 'Deny' }]} />
          </section>
        );
      })}
    </div>
  );
}
