import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(300), auth: z.string().max(100) }) });

export async function POST(req: Request) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Bad subscription.');
    const { error } = await createAdminClient().from('push_subscriptions').upsert({
      user_id: member.userId, endpoint: parsed.data.endpoint, p256dh: parsed.data.keys.p256dh, auth: parsed.data.keys.auth,
      user_agent: (req.headers.get('user-agent') ?? '').slice(0, 200),
    }, { onConflict: 'endpoint' });
    if (error) return fail(500, 'server', 'Could not save.');
    return ok();
  });
}
