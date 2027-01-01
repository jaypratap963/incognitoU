import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { createAdminClient } from '@/lib/supabase/admin';
import { openText } from '@/lib/crypto/vault';
import { ladderAction } from '@/lib/domain/strikes';
import { NoteAction, StrikeForm } from '@/components/AdminActions';
import type { SnapshotLine } from '@/lib/safety/service';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Report · Admin' };

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const admin = await requireAdmin();
  const db = createAdminClient();
  const { data: r } = await db.from('reports').select('*').eq('id', id).maybeSingle();
  if (!r) notFound();
  await db.from('audit_log').insert({ actor: admin.id, action: 'report.view', target: id }); // every reviewer access is logged

  let lines: SnapshotLine[] = []; let snapshotNote: string | null = null;
  if (r.snapshot_enc) { try { lines = JSON.parse(openText('snapshot', id, r.snapshot_enc as string)); } catch { snapshotNote = 'Snapshot could not be decrypted.'; } }
  else snapshotNote = 'The snapshot has been deleted (retention period passed).';

  const ids = [r.reporter, r.reported].filter(Boolean) as string[];
  const { data: us } = await db.from('users').select('id,alias,status').in('id', ids);
  const name = (uid: string | null) => (us ?? []).find((u) => u.id === uid)?.alias ?? (uid ? '?' : 'automatic filter');
  const { count: prior } = await db.from('strikes').select('*', { count: 'exact', head: true }).eq('user_id', r.reported as string).eq('severity', 1);
  const next = ladderAction(prior ?? 0);
  const open = r.status === 'open';

  return (
    <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
      <div className="space-y-5">
        <div>
          <h1 className="text-3xl font-extrabold capitalize">{String(r.reason).replace(/_/g, ' ')}</h1>
          <p className="mt-1 text-sm muted">{r.source === 'auto' ? 'Automatic flag' : `Reported by ${name(r.reporter as string)}`} · against <strong className="text-ink">{name(r.reported as string)}</strong> · {String(r.created_at).slice(0, 16).replace('T', ' ')} UTC{r.severity === 'high' ? ' · HIGH severity' : ''}</p>
        </div>
        {r.details && <p className="notice">Reporter’s note: {r.details as string}</p>}
        <section className="card space-y-2" aria-label="Last 30 messages">
          <h2 className="text-lg font-bold">Last 30 messages</h2>
          {snapshotNote && <p className="muted">{snapshotNote}</p>}
          {lines.map((l, i) => (
            <p key={i} className={`rounded-xl px-3 py-2 text-sm ${l.who === 'reported' || l.who === 'sender' ? 'bg-rose-50' : 'bg-iu-50'} ${l.blocked ? 'ring-1 ring-rose-300' : ''}`}>
              <span className="mr-2 text-xs font-bold uppercase text-ink/50">{l.who}{l.blocked ? ' (blocked, not delivered)' : ''}</span>{l.text}
            </p>
          ))}
        </section>
      </div>
      <aside className="space-y-5">
        {open ? (
          <>
            <section className="card space-y-3">
              <h2 className="text-lg font-bold">Take action</h2>
              <p className="text-sm muted">Prior strikes: {prior ?? 0}. Next on the ladder: <strong>{next}</strong>.{r.severity === 'high' ? ' High severity: you can skip the ladder.' : ''}</p>
              <StrikeForm url={`/api/admin/reports/${id}`} defaultAction={r.severity === 'high' ? 'ban' : 'auto'} />
            </section>
            <section className="card space-y-3"><h2 className="text-lg font-bold">No violation</h2><NoteAction url={`/api/admin/reports/${id}`} actions={[{ action: 'dismiss', label: 'Dismiss report' }]} /></section>
          </>
        ) : <section className="card"><p className="font-bold capitalize">{r.status as string}</p><p className="text-sm muted">{r.resolution as string | null}</p></section>}
      </aside>
    </div>
  );
}
