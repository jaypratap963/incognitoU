import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { claimCard } from '@/lib/rewards/service';
import { allowAll } from '@/lib/ratelimit';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.object({ cardId: z.string().uuid(), upi: z.string().max(100), upiConfirm: z.string().max(100) });

export async function POST(req: Request) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Enter your UPI ID twice.');
    if (!(await allowAll([{ key: `claim:user:${member.userId}`, windowSeconds: 3600, max: 10 }]))) return fail(429, 'rate_limited', 'Too many tries. Try again later.');
    await claimCard(createAdminClient(), member.userId, parsed.data.cardId, parsed.data.upi, parsed.data.upiConfirm);
    return ok();
  });
}
