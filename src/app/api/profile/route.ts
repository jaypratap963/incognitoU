import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';
import { INTEREST_IDS, MAX_INTERESTS } from '@/lib/domain/interests';

export const runtime = 'nodejs';

const Body = z.object({
  intent: z.enum(['chat', 'friends', 'open']),
  interests: z.array(z.enum(INTEREST_IDS)).max(MAX_INTERESTS),
  // Shown to a chat partner ONLY after you both tap Reveal. Optional.
  firstName: z.string().trim().max(30).nullable(),
  about: z.string().trim().max(140).nullable(),
});

export async function POST(req: Request) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Check your details and try again.');
    const b = parsed.data;
    const { error } = await createAdminClient().from('users').update({
      intent: b.intent, interests: [...new Set(b.interests)],
      first_name: b.firstName || null, about: b.about || null,
    }).eq('id', member.userId);
    if (error) return fail(500, 'server', 'Could not save. Try again.');
    return ok();
  });
}
