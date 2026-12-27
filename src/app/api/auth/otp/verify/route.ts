import { z } from 'zod';
import { serverEnv } from '@/lib/config/env';
import { hashEmail } from '@/lib/crypto/emailHash';
import { verifyOtp } from '@/lib/crypto/otp';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { allowAll } from '@/lib/ratelimit';
import { createAdmin, createMember, findAdminId, findMember, mintLoginTokenHash } from '@/lib/auth/provision';
import { fail, ipHash, ok, sameOrigin } from '@/lib/http/request';

export const runtime = 'nodejs';

const Body = z.object({
  email: z.string().trim().max(254).email(),
  code: z.string().regex(/^\d{6}$/),
  purpose: z.enum(['user', 'admin']).default('user'),
});

const BAD_CODE = "That code didn't work. Check it or request a new one.";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Enter the 6-digit code.');
  const { email, code, purpose } = parsed.data;

  const env = serverEnv();
  const emailHash = hashEmail(email, env.EMAIL_PEPPER);
  const ip = ipHash(req.headers, env.EMAIL_PEPPER);

  const allowed = await allowAll([
    { key: `otp_verify:email:${emailHash}`, windowSeconds: 600, max: 5 },
    { key: `otp_verify:ip:${ip}`, windowSeconds: 600, max: 30 },
  ]);
  if (!allowed) return fail(429, 'rate_limited', 'Too many attempts. Request a new code in a few minutes.');

  const admin = createAdminClient();
  const { data: challenge } = await admin
    .from('otp_challenges')
    .select('id,code_hash,age_confirmed')
    .eq('email_hash', emailHash)
    .eq('purpose', purpose)
    .is('consumed_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!challenge || !verifyOtp(env.EMAIL_PEPPER, purpose, emailHash, code, challenge.code_hash as string)) {
    return fail(400, 'invalid_code', BAD_CODE);
  }

  // Single use, atomically.
  const { data: consumed } = await admin
    .from('otp_challenges')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', challenge.id)
    .is('consumed_at', null)
    .select('id');
  if (!consumed || consumed.length !== 1) return fail(400, 'invalid_code', BAD_CODE);

  let authUserId: string;
  let next: string;

  if (purpose === 'admin') {
    if (!env.ADMIN_EMAIL_HASHES.includes(emailHash)) return fail(400, 'invalid_code', BAD_CODE);
    authUserId = (await findAdminId(admin, emailHash)) ?? (await createAdmin(admin, { emailHash, domain: env.AUTH_SYNTHETIC_DOMAIN }));
    next = '/admin/mfa';
  } else {
    const member = await findMember(admin, emailHash);
    if (member) {
      if (member.status === 'banned') return fail(403, 'banned', 'This account can’t be used on incognitoU.');
      if (member.status === 'suspended' && member.suspended_until && new Date(member.suspended_until) > new Date()) {
        return fail(403, 'suspended', 'This account is suspended for now.');
      }
      authUserId = member.id;
      next = member.onboarded_at ? '/lobby' : '/onboarding';
    } else {
      if (!challenge.age_confirmed) return fail(400, 'age', 'Confirm that you are 18 or older to sign up.');
      authUserId = await createMember(admin, { emailHash, domain: env.AUTH_SYNTHETIC_DOMAIN });
      next = '/onboarding';
    }
  }

  // Exchange a one-time token for a normal Supabase session cookie.
  const tokenHash = await mintLoginTokenHash(admin, authUserId);
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  if (error) {
    console.error('session mint failed', error.message);
    return fail(500, 'server', 'Could not start your session. Try again.');
  }
  return ok({ next });
}
