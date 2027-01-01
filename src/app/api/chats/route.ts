import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { getActiveMatchId } from '@/lib/chat/service';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handle(req, false, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const me = member.userId;
    const admin = createAdminClient();
    const now = Date.now();

    const active = await getActiveMatchId(admin, me);
    const { data: reqRows } = await admin.from('matches').select('id,user_a,user_b,ended_at')
      .eq('state', 'ended').eq('end_reason', 'expired').eq('keep_declined', false)
      .gt('ended_at', new Date(now - 48 * 3_600_000).toISOString())
      .or(`and(user_a.eq.${me},b_keep.eq.true,a_keep.eq.false),and(user_b.eq.${me},a_keep.eq.true,b_keep.eq.false)`);
    const { data: recentRows } = await admin.from('matches').select('id,user_a,user_b,ended_at,end_reason')
      .eq('state', 'ended').gt('ended_at', new Date(now - 72 * 3_600_000).toISOString())
      .or(`user_a.eq.${me},user_b.eq.${me}`).order('ended_at', { ascending: false }).limit(20);

    const otherOf = (m: { user_a: string; user_b: string }) => (m.user_a === me ? m.user_b : m.user_a);
    const ids = new Set<string>();
    if (active) {
      const { data } = await admin.from('matches').select('user_a,user_b').eq('id', active.id).single();
      if (data) ids.add(otherOf(data as { user_a: string; user_b: string }));
    }
    for (const m of [...(reqRows ?? []), ...(recentRows ?? [])]) ids.add(otherOf(m as { user_a: string; user_b: string }));
    const { data: users } = await admin.from('users').select('id,alias').in('id', [...ids]);
    const alias = new Map((users ?? []).map((u) => [u.id as string, u.alias as string]));

    let activeOut: { id: string; expiresAt: string; state: string; alias: string } | null = null;
    if (active) {
      const { data } = await admin.from('matches').select('user_a,user_b').eq('id', active.id).single();
      activeOut = { id: active.id, expiresAt: active.expires_at, state: active.state, alias: alias.get(otherOf(data as { user_a: string; user_b: string })) ?? 'Someone' };
    }
    const requestIds = new Set((reqRows ?? []).map((r) => r.id as string));
    return ok({
      active: activeOut,
      requests: (reqRows ?? []).map((m) => ({ id: m.id as string, alias: alias.get(otherOf(m as { user_a: string; user_b: string })) ?? 'Someone', expiresAt: new Date(Date.parse(m.ended_at as string) + 48 * 3_600_000).toISOString() })),
      recent: (recentRows ?? []).filter((m) => !requestIds.has(m.id as string))
        .map((m) => ({ id: m.id as string, alias: alias.get(otherOf(m as { user_a: string; user_b: string })) ?? 'Someone', endedAt: m.ended_at as string })),
    });
  });
}
