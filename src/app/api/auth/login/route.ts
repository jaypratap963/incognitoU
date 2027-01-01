import { z } from 'zod';
import { serverEnv } from '@/lib/config/env';
import { hashEmail, normalizeEmail } from '@/lib/crypto/emailHash';
import { sealText } from '@/lib/crypto/vault';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { allowAll } from '@/lib/ratelimit';
import { findAdminId, findMember, startPasswordSession } from '@/lib/auth/provision';
import { fail, ipHash, ok, sameOrigin } from '@/lib/http/request';

export const runtime = 'nodejs';

const Body = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(1).max(200),
  purpose: z.enum(['user', 'admin']).default('user'),
});

const WRONG = 'Wrong email or password. If you haven’t set a password yet, use “Forgot password”.';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Enter your email and password.');
  const { email, password, purpose } = parsed.data;

  const env = serverEnv();
  const emailHash = hashEmail(email, env.EMAIL_PEPPER);
  const ip = ipHash(req.headers, env.EMAIL_PEPPER);
  const allowed = await allowAll([
    { key: `login:email:${emailHash}`, windowSeconds: 900, max: 10 },
    { key: `login:ip:${ip}`, windowSeconds: 900, max: 40 },
  ]);
  if (!allowed) return fail(429, 'rate_limited', 'Too many attempts. Wait 15 minutes or reset your password.');

  const admin = createAdminClient();

  if (purpose === 'admin') {
    const adminId = env.ADMIN_EMAIL_HASHES.includes(emailHash) ? await findAdminId(admin, emailHash) : null;
    if (!adminId || !(await startPasswordSession(admin, adminId, password))) return fail(401, 'invalid', WRONG);
    return ok({ next: '/admin' });
  }

  const member = await findMember(admin, emailHash);
  if (!member || !member.password_set_at || !(await startPasswordSession(admin, member.id, password))) {
    return fail(401, 'invalid', WRONG);
  }
  if (member.status === 'banned') {
    await (await createClient()).auth.signOut();
    return fail(403, 'banned', 'This account has been closed. You can appeal below.');
  }
  // Backfill the encrypted admin-only email copy for accounts created before it existed.
  if (!member.email_enc) {
    await admin.from('users').update({ email_enc: sealText('email', member.id, normalizeEmail(email)) }).eq('id', member.id);
  }
  return ok({ next: member.onboarded_at ? '/home' : '/onboarding' });
}
