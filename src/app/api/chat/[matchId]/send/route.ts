import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { after } from 'next/server';
import { getMatchForMember, sendMessage } from '@/lib/chat/service';
import { notifyNewMessage } from '@/lib/push/notify';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.object({ body: z.string().max(2000) });

export async function POST(req: Request, ctx: { params: Promise<{ matchId: string }> }) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const { matchId } = await ctx.params;
    if (!z.string().uuid().safeParse(matchId).success) return fail(404, 'not_found', 'Chat not found.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Write something first.');

    const admin = createAdminClient();
    const mm = await getMatchForMember(admin, matchId, member.userId);
    const message = await sendMessage(admin, mm, member.userId, parsed.data.body);
    after(() => notifyNewMessage(createAdminClient(), mm.m.id, mm.m.session_id, mm.otherId));
    return ok({ message });
  });
}
