import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { getMatchForMember } from '@/lib/chat/service';
import { fileUserReport } from '@/lib/safety/service';
import { REPORT_REASONS } from '@/lib/domain/strikes';
import { allowAll } from '@/lib/ratelimit';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.object({ reason: z.enum(REPORT_REASONS.map((r) => r.id) as [string, ...string[]]), details: z.string().trim().max(500).optional() });

/** One-tap report: snapshots the last 30 messages (encrypted), ends the chat now and blocks the person. */
export async function POST(req: Request, ctx: { params: Promise<{ matchId: string }> }) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const { matchId } = await ctx.params;
    if (!z.string().uuid().safeParse(matchId).success) return fail(404, 'not_found', 'Chat not found.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Choose a reason.');
    if (!(await allowAll([{ key: `report:user:${member.userId}`, windowSeconds: 3600, max: 10 }]))) return fail(429, 'rate_limited', 'Too many reports. Try again later.');

    const admin = createAdminClient();
    const mm = await getMatchForMember(admin, matchId, member.userId);
    const out = await fileUserReport(admin, mm.m, member.userId, mm.otherId, parsed.data.reason, parsed.data.details ?? null);
    return ok({ severity: out.severity });
  });
}
