import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { buildChatView, getMatchForMember } from '@/lib/chat/service';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Id = z.string().uuid();

export async function GET(req: Request, ctx: { params: Promise<{ matchId: string }> }) {
  return handle(req, false, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const { matchId } = await ctx.params;
    if (!Id.safeParse(matchId).success) return fail(404, 'not_found', 'Chat not found.');
    const after = new URL(req.url).searchParams.get('after') ?? undefined;
    if (after && Number.isNaN(Date.parse(after))) return fail(400, 'bad_request', 'Bad cursor.');

    const admin = createAdminClient();
    const mm = await getMatchForMember(admin, matchId, member.userId);
    // keep the member "present" in their session while they read the chat
    await admin.rpc('touch_presence', { p_user: member.userId, p_session: mm.m.session_id });
    return ok({ ...(await buildChatView(admin, mm, member.userId, after)) });
  });
}
