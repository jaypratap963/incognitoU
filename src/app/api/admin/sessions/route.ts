import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentAdmin } from '@/lib/auth/requireMember';
import { getCheckinSession, openSessionNow } from '@/lib/session/sessions';
import { runRound } from '@/lib/session/service';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('open'), minutes: z.number().int().min(10).max(240) }),
  z.object({ action: z.literal('round') }),
]);

export async function POST(req: Request) {
  return handle(req, true, async () => {
    const adminUser = await currentAdmin();
    if (!adminUser) return fail(403, 'forbidden', 'Admin sign-in with MFA required.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Bad request.');

    const db = createAdminClient();
    if (parsed.data.action === 'open') {
      const s = await openSessionNow(db, parsed.data.minutes);
      await db.from('audit_log').insert({ actor: adminUser.userId, action: 'admin.session.open', target: s.id });
      return ok({ sessionId: s.id });
    }
    const session = await getCheckinSession(db);
    if (!session) return fail(409, 'no_session', 'No session is open.');
    const result = await runRound(db, session);
    await db.from('audit_log').insert({ actor: adminUser.userId, action: 'admin.round.run', target: session.id });
    return ok({ result });
  });
}
