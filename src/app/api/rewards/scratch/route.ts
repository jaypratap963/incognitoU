import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const parsed = z.object({ cardId: z.string().uuid() }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Bad request.');
    const { data, error } = await createAdminClient().rpc('scratch_card', { p_card: parsed.data.cardId, p_user: member.userId });
    if (error) return fail(404, 'not_found', 'Card not found.');
    return ok({ prize: data });
  });
}
