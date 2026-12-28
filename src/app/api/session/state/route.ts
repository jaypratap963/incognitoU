import { after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { getCheckinSession, isLive } from '@/lib/session/sessions';
import { describeCheckin, maybeRunRound } from '@/lib/session/service';
import { getActiveMatchId } from '@/lib/chat/service';
import { currentOrNextSession } from '@/lib/domain/nextSession';
import { serverEnv } from '@/lib/config/env';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handle(req, false, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const admin = createAdminClient();
    const now = new Date();

    const [session, active] = await Promise.all([getCheckinSession(admin, now), getActiveMatchId(admin, member.userId)]);
    const next = currentOrNextSession(now);
    const base = {
      now: now.toISOString(),
      next: { startsAt: next.start.toISOString(), endsAt: next.end.toISOString(), live: next.live },
      activeMatch: active ? { id: active.id, expiresAt: active.expires_at, state: active.state } : null,
    };
    if (!session) return ok({ ...base, session: null, checkin: null, endedMatch: null, nextRoundInSeconds: null });

    await admin.rpc('touch_presence', { p_user: member.userId, p_session: session.id });
    const checkin = await describeCheckin(admin, session, member.userId, now);
    const live = isLive(session, now);

    // Rounds run lazily while people are in the lobby (no cron needed). The response is not delayed.
    if (checkin) after(async () => { try { await maybeRunRound(createAdminClient(), session); } catch (e) { console.error('round failed', e instanceof Error ? e.message : e); } });

    let endedMatch: { id: string; reason: string; byMe: boolean } | null = null;
    if (checkin?.state === 'in_chat' && !active) {
      const { data } = await admin.from('matches').select('id,end_reason,ended_by')
        .eq('session_id', session.id).eq('state', 'ended').or(`user_a.eq.${member.userId},user_b.eq.${member.userId}`)
        .order('ended_at', { ascending: false }).limit(1);
      const m = data?.[0];
      if (m) endedMatch = { id: m.id as string, reason: (m.end_reason as string) ?? 'leave', byMe: m.ended_by === member.userId };
    }

    let nextRoundInSeconds: number | null = null;
    if (checkin && live) {
      const { data } = await admin.from('round_state').select('last_run_at').eq('session_id', session.id).maybeSingle();
      const last = data ? Date.parse(data.last_run_at as string) : 0;
      nextRoundInSeconds = Math.max(0, Math.round(serverEnv().ROUND_SECONDS - (now.getTime() - last) / 1000));
    }

    return ok({
      ...base,
      session: { id: session.id, startsAt: session.starts_at, endsAt: session.ends_at, live },
      checkin, endedMatch, nextRoundInSeconds,
    });
  });
}
