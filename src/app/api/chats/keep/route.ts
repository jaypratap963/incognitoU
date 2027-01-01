import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { mapDbError } from '@/lib/session/service';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.object({ matchId: z.string().uuid(), action: z.enum(['accept', 'decline']) });

/** Answer a "wants to keep going" request. Declining is silent: the other person is never told. */
export async function POST(req: Request) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Bad request.');
    const admin = createAdminClient();
    const { matchId, action } = parsed.data;
    const { error } = action === 'accept'
      ? await admin.rpc('accept_keep', { p_match: matchId, p_user: member.userId })
      : await admin.rpc('decline_keep', { p_match: matchId, p_user: member.userId });
    if (error) throw mapDbError(error.message);
    return ok({ matchId });
  });
}
