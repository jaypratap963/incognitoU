import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { issueCardsFor, rewardsView } from '@/lib/rewards/service';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handle(req, false, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const admin = createAdminClient();
    await issueCardsFor(admin, member.userId); // pick up anything that qualified since the last visit
    return ok({ ...(await rewardsView(admin, member.userId)) });
  });
}
