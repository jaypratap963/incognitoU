import { z } from 'zod';
import { serverEnv } from '@/lib/config/env';
import { hashEmail, isAllowedDomain, normalizeEmail } from '@/lib/crypto/emailHash';
import { createAdminClient } from '@/lib/supabase/admin';
import { allowAll } from '@/lib/ratelimit';
import { consumeCode } from '@/lib/auth/otpFlow';
import { createMember, findMember, startPasswordSession } from '@/lib/auth/provision';
import { validatePassword } from '@/lib/domain/password';
import { fail, ipHash, ok, sameOrigin } from '@/lib/http/request';

export const runtime = 'nodejs';

const Body = z.object({
  email: z.string().trim().max(254).email(),
  code: z.string().regex(/^\d{6}$/),
  password: z.string().min(1).max(200),
  referralCode: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/).optional().or(z.literal('').transform(() => undefined)),
});

/** Step 2 of sign-up: code + chosen password create the account and start the session. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Enter the 6-digit code and a password.');
  const { email, code, password, referralCode } = parsed.data;

  const env = serverEnv();
  const emailHash = hashEmail(email, env.EMAIL_PEPPER);
  const ip = ipHash(req.headers, env.EMAIL_PEPPER);
  const allowed = await allowAll([
    { key: `otp_verify:email:${emailHash}`, windowSeconds: 600, max: 5 },
    { key: `otp_verify:ip:${ip}`, windowSeconds: 600, max: 30 },
  ]);
  if (!allowed) return fail(429, 'rate_limited', 'Too many attempts. Request a new code in a few minutes.');

  const pwError = validatePassword(password, email); // checked first so a weak password doesn't burn the code
  if (pwError) return fail(400, 'weak_password', pwError);
  if (!isAllowedDomain(email, env.ALLOWED_EMAIL_DOMAIN)) return fail(400, 'domain', 'Use your college email.');

  const admin = createAdminClient();
  const ch = await consumeCode(admin, { emailHash, purpose: 'user', code });
  if (!ch) return fail(400, 'invalid_code', 'That code didn’t work. Check it or request a new one.');
  if (!ch.ageConfirmed) return fail(400, 'age', 'Confirm that you are 18 or older to sign up.');
  if (await findMember(admin, emailHash)) return fail(409, 'exists', 'You already have an account with this email. Log in instead.');

  const userId = await createMember(admin, {
    emailHash, email: normalizeEmail(email), domain: env.AUTH_SYNTHETIC_DOMAIN, password, referralCode,
  });
  if (!(await startPasswordSession(admin, userId, password))) return fail(500, 'server', 'Account created. Please log in.');
  return ok({ next: '/onboarding' });
}
