import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fail, ok, sameOrigin } from '@/lib/http/request';
import { INTEREST_IDS, MAX_INTERESTS } from '@/lib/domain/interests';

export const runtime = 'nodejs';

const Body = z.object({
  gender: z.enum(['f', 'm', 'other']),
  intent: z.enum(['chat', 'friends', 'open']),
  interests: z.array(z.enum(INTEREST_IDS)).max(MAX_INTERESTS),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail(401, 'auth', 'Sign in first.');

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Check your choices and try again.');
  const b = parsed.data;

  // Gender is set once, server-side only (clients have no UPDATE privilege on it).
  const { data, error } = await createAdminClient()
    .from('users')
    .update({
      gender: b.gender,
      intent: b.intent,
      interests: [...new Set(b.interests)],
      onboarded_at: new Date().toISOString(),
    })
    .eq('id', user.id)
    .is('gender', null)
    .select('id');
  if (error) return fail(500, 'server', 'Could not save. Try again.');
  if (!data || data.length === 0) return fail(409, 'done', 'Your profile is already set up.');
  return ok();
}
