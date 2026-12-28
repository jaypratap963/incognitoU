import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { getMatchForMember, runMatchAction } from '@/lib/chat/service';
import { allowAll } from '@/lib/ratelimit';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.object({ action: z.enum(['skip', 'leave', 'block', 'keep', 'reveal']) });

export async function POST(req: Request, ctx: { params: Promise<{ matchId: string }> }) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const { matchId } = await ctx.params;
    if (!z.string().uuid().safeParse(matchId).success) return fail(404, 'not_found', 'Chat not found.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Unknown action.');
    if (!(await allowAll([{ key: `chat_action:user:${member.userId}`, windowSeconds: 60, max: 20 }]))) {
      return fail(429, 'rate_limited', 'Slow down a little.');
    }

    const admin = createAdminClient();
    const mm = await getMatchForMember(admin, matchId, member.userId);
    await runMatchAction(admin, mm, member.userId, parsed.data.action);
    return ok();
  });
}
