import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.object({ session: z.boolean(), match: z.boolean(), message: z.boolean(), keep: z.boolean(), rewards: z.boolean() });

export async function POST(req: Request) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Bad request.');
    await createAdminClient().from('users').update({ notif_prefs: parsed.data }).eq('id', member.userId);
    return ok();
  });
}
