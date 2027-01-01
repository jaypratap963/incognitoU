import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { getCheckinSession } from '@/lib/session/sessions';
import { ApiError, applyCheckinAction } from '@/lib/session/service';
import { allowAll } from '@/lib/ratelimit';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.object({ action: z.enum(['in', 'out', 'resume']), trusted: z.boolean().optional() });

export async function POST(req: Request) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Unknown action.');

    if (!(await allowAll([{ key: `checkin:user:${member.userId}`, windowSeconds: 60, max: 12 }]))) {
      return fail(429, 'rate_limited', 'Slow down a little.');
    }
    const admin = createAdminClient();
    const session = await getCheckinSession(admin);
    if (!session) throw new ApiError(409, 'no_session', 'There’s no session open for check-in yet.');
    await applyCheckinAction(admin, session, member.userId, parsed.data.action, parsed.data.trusted === true);
    return ok();
  });
}
