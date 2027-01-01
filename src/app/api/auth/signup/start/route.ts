import { z } from 'zod';
import { serverEnv } from '@/lib/config/env';
import { hashEmail, isAllowedDomain, normalizeEmail } from '@/lib/crypto/emailHash';
import { createAdminClient } from '@/lib/supabase/admin';
import { allowAll } from '@/lib/ratelimit';
import { issueCode } from '@/lib/auth/otpFlow';
import { findMember } from '@/lib/auth/provision';
import { fail, ipHash, ok, sameOrigin } from '@/lib/http/request';

export const runtime = 'nodejs';

const Body = z.object({
  email: z.string().trim().max(254).email(),
  ageConfirmed: z.boolean().optional(),
  referralCode: z.string().trim().toUpperCase().regex(/^[A-Z2-9]{6}$/).optional().or(z.literal('').transform(() => undefined)),
});

/** Step 1 of sign-up: checks the email and sends the one-time code. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Check your email and referral code and try again.');
  const { email, ageConfirmed, referralCode } = parsed.data;

  const env = serverEnv();
  const emailHash = hashEmail(email, env.EMAIL_PEPPER);
  const ip = ipHash(req.headers, env.EMAIL_PEPPER);
  const allowed = await allowAll([
    { key: `otp_req:email:${emailHash}`, windowSeconds: 600, max: 3 },
    { key: `otp_req:ip:${ip}`, windowSeconds: 600, max: 10 },
  ]);
  if (!allowed) return fail(429, 'rate_limited', 'Too many attempts. Wait a few minutes and try again.');

  if (!isAllowedDomain(email, env.ALLOWED_EMAIL_DOMAIN)) {
    return fail(400, 'domain', `Use your college email (@${env.ALLOWED_EMAIL_DOMAIN.join(', @')}).`);
  }
  if (!ageConfirmed) return fail(400, 'age', 'Confirm that you are 18 or older to continue.');

  const admin = createAdminClient();
  const { data: banned } = await admin.from('banned_hashes').select('email_hash').eq('email_hash', emailHash).maybeSingle();
  if (banned) return fail(403, 'banned', 'This email can’t be used on incognitoU.');
  if (await findMember(admin, emailHash)) return fail(409, 'exists', 'You already have an account with this email. Log in instead.');

  if (referralCode) {
    const { data: ref } = await admin.from('users').select('id').eq('referral_code', referralCode).maybeSingle();
    if (!ref) return fail(400, 'referral', 'That referral code isn’t valid. Check it or leave it empty.');
  }

  const sent = await issueCode(admin, { emailHash, purpose: 'user', toEmail: normalizeEmail(email), ageConfirmed: true });
  return sent ? ok() : fail(502, 'mail', 'Could not send the email. Try again in a minute.');
}
