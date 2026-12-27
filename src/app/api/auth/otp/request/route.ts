import { z } from 'zod';
import { serverEnv } from '@/lib/config/env';
import { hashEmail, isAllowedDomain, normalizeEmail } from '@/lib/crypto/emailHash';
import { generateCode, hashOtp } from '@/lib/crypto/otp';
import { createAdminClient } from '@/lib/supabase/admin';
import { allowAll } from '@/lib/ratelimit';
import { otpMail, sendMail } from '@/lib/email/send';
import { fail, ipHash, ok, sameOrigin } from '@/lib/http/request';

export const runtime = 'nodejs';

const OTP_MINUTES = 10;

const Body = z.object({
  email: z.string().trim().max(254).email(),
  purpose: z.enum(['user', 'admin']).default('user'),
  ageConfirmed: z.boolean().optional(),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Enter a valid email address.');
  const { email, purpose, ageConfirmed } = parsed.data;

  const env = serverEnv();
  const normalized = normalizeEmail(email);
  const emailHash = hashEmail(email, env.EMAIL_PEPPER);
  const ip = ipHash(req.headers, env.EMAIL_PEPPER);

  const allowed = await allowAll([
    { key: `otp_req:email:${emailHash}`, windowSeconds: 600, max: 3 },
    { key: `otp_req:ip:${ip}`, windowSeconds: 600, max: 10 },
  ]);
  if (!allowed) return fail(429, 'rate_limited', 'Too many attempts. Wait a few minutes and try again.');

  if (purpose === 'user') {
    if (!isAllowedDomain(email, env.ALLOWED_EMAIL_DOMAIN)) {
      return fail(400, 'domain', `Use your college email (@${env.ALLOWED_EMAIL_DOMAIN.join(', @')}).`);
    }
    if (!ageConfirmed) return fail(400, 'age', 'Confirm that you are 18 or older to continue.');
  } else if (!env.ADMIN_EMAIL_HASHES.includes(emailHash)) {
    return ok(); // do not reveal who is an admin
  }

  const admin = createAdminClient();
  const code = generateCode();

  // One live code per (email, purpose).
  await admin.from('otp_challenges').delete().eq('email_hash', emailHash).eq('purpose', purpose);
  const { error } = await admin.from('otp_challenges').insert({
    email_hash: emailHash,
    purpose,
    code_hash: hashOtp(env.EMAIL_PEPPER, purpose, emailHash, code),
    age_confirmed: purpose === 'user' ? true : false,
    expires_at: new Date(Date.now() + OTP_MINUTES * 60_000).toISOString(),
  });
  if (error) return fail(500, 'server', 'Something went wrong. Try again.');

  try {
    await sendMail(otpMail(normalized, code, OTP_MINUTES));
  } catch (e) {
    console.error('mail send failed', e instanceof Error ? e.message : 'unknown');
    await admin.from('otp_challenges').delete().eq('email_hash', emailHash).eq('purpose', purpose);
    return fail(502, 'mail', 'Could not send the email. Try again in a minute.');
  }
  return ok();
}
