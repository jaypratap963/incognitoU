import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { createAdminClient } from '@/lib/supabase/admin';
import { openText } from '@/lib/crypto/vault';
import { ButtonAction, BadgeForm, StrikeForm } from '@/components/AdminActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'User · Admin' };

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const admin = await requireAdmin();
  const db = createAdminClient();
  const { data: u } = await db.from('users').select('*').eq('id', id).maybeSingle();
  if (!u) notFound();
  await db.from('audit_log').insert({ actor: admin.id, action: 'user.view', target: id });

  let email = '(not stored yet: appears after their next login)';
  if (u.email_enc) { try { email = openText('email', id, u.email_enc as string); } catch { email = '(could not decrypt)'; } }

  const [{ data: strikes }, { data: matches }, { data: referrer }, { count: referred }] = await Promise.all([
    db.from('strikes').select('reason,severity,action,created_at').eq('user_id', id).order('created_at', { ascending: false }),
    db.from('matches').select('id,user_a,user_b,state,end_reason,created_at').or(`user_a.eq.${id},user_b.eq.${id}`).order('created_at', { ascending: false }).limit(30),
    u.referred_by ? db.from('users').select('alias').eq('id', u.referred_by as string).maybeSingle() : Promise.resolve({ data: null }),
    db.from('referrals').select('*', { count: 'exact', head: true }).eq('referrer_id', id),
  ]);
  const otherIds = [...new Set((matches ?? []).map((m) => (m.user_a === id ? m.user_b : m.user_a) as string))];
  const { data: others } = otherIds.length ? await db.from('users').select('id,alias').in('id', otherIds) : { data: [] };
  const alias = new Map((others ?? []).map((o) => [o.id as string, o.alias as string]));
  const base = `/api/admin/users/${id}`;
  const rows: [string, string][] = [
    ['Alias', u.alias], ['Email', email], ['Gender (self-declared)', u.gender ?? '-'], ['Intent', u.intent], ['Interests', (u.interests as string[]).join(', ') || '-'],
    ['First name', u.first_name ?? '-'], ['About', u.about ?? '-'], ['Status', `${u.status}${u.suspended_until ? ` until ${String(u.suspended_until).slice(0, 10)}` : ''}`],
    ['Reputation', String(u.reputation)], ['Verified girl', u.verified_girl ? 'yes' : 'no'], ['Badges', (u.badges as string[]).join(', ') || '-'],
    ['Referral code', u.referral_code], ['Referred by', (referrer as { alias?: string } | null)?.alias ?? '-'], ['People referred', String(referred ?? 0)],
    ['Joined', String(u.created_at).slice(0, 10)], ['Test account', u.is_test ? 'yes' : 'no'],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-6">
        <h1 className="text-3xl font-extrabold">{u.alias as string}</h1>
        <section className="card"><dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map(([k, v]) => <div key={k}><dt className="text-xs font-bold uppercase tracking-wide text-ink/50">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}
        </dl></section>

        <section className="card">
          <h2 className="text-lg font-bold">Connections</h2>
          <p className="text-sm muted">Who they were matched with. Chat content is only available from a report or flag.</p>
          <table className="mt-3 w-full text-left text-sm"><thead className="text-ink/60"><tr><th className="py-1">With</th><th>Started</th><th>State</th></tr></thead>
            <tbody>{(matches ?? []).map((m) => (
              <tr key={m.id as string} className="border-t border-line"><td className="py-1.5 font-semibold">{alias.get((m.user_a === id ? m.user_b : m.user_a) as string) ?? '?'}</td>
                <td>{String(m.created_at).slice(0, 16).replace('T', ' ')}</td><td>{m.state as string}{m.end_reason ? ` (${m.end_reason})` : ''}</td></tr>))}
              {(matches ?? []).length === 0 && <tr><td colSpan={3} className="py-3 muted">No chats yet.</td></tr>}</tbody></table>
        </section>

        <section className="card">
          <h2 className="text-lg font-bold">Strikes</h2>
          <ul className="mt-2 space-y-1.5 text-sm">{(strikes ?? []).map((s, i) => <li key={i}><span className="font-semibold">{s.action as string}</span> · {s.reason as string} · {String(s.created_at).slice(0, 10)}{(s.severity as number) >= 3 ? ' · high' : ''}</li>)}
            {(strikes ?? []).length === 0 && <li className="muted">None.</li>}</ul>
        </section>
      </div>

      <aside className="space-y-6">
        <section className="card space-y-3">
          <h2 className="text-lg font-bold">Verified tag</h2>
          <div className="flex gap-2">
            <ButtonAction url={base} body={{ action: 'verify_girl' }} label="Grant verified" variant="primary" />
            <ButtonAction url={base} body={{ action: 'unverify_girl' }} label="Remove" />
          </div>
          <BadgeForm url={base} />
        </section>
        <section className="card space-y-3">
          <h2 className="text-lg font-bold">Moderation</h2>
          <StrikeForm url={base} needsReason />
          {u.status !== 'active' && <ButtonAction url={base} body={{ action: 'restore' }} label="Restore account" variant="primary" confirmText="Restore this account and clear any ban record?" />}
        </section>
      </aside>
    </div>
  );
}
