import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { serverEnv } from '@/lib/config/env';
import { hashEmail, normalizeEmail } from '@/lib/crypto/emailHash';
import { sealText } from '@/lib/crypto/vault';
import { createAdminClient } from '@/lib/supabase/admin';
import { allowAll } from '@/lib/ratelimit';
import { fail, ipHash, ok, sameOrigin } from '@/lib/http/request';

export const runtime = 'nodejs';

const Body = z.object({ email: z.string().trim().max(254).email(), message: z.string().trim().min(10).max(1000) });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Enter your email and tell us what happened (10+ characters).');
  const env = serverEnv();
  const emailHash = hashEmail(parsed.data.email, env.EMAIL_PEPPER);
  if (!(await allowAll([
    { key: `appeal:email:${emailHash}`, windowSeconds: 86_400, max: 2 },
    { key: `appeal:ip:${ipHash(req.headers, env.EMAIL_PEPPER)}`, windowSeconds: 3600, max: 5 },
  ]))) return fail(429, 'rate_limited', 'You’ve already sent an appeal. We’ll review it.');
  const id = randomUUID();
  const { error } = await createAdminClient().from('appeals').insert({
    id, email_hash: emailHash, email_enc: sealText('email', id, normalizeEmail(parsed.data.email)), message: parsed.data.message,
  });
  return error ? fail(500, 'server', 'Could not send. Try again.') : ok();
}
