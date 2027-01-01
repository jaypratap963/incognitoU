import { z } from 'zod';
import { serverEnv } from '@/lib/config/env';
import { hashEmail, normalizeEmail } from '@/lib/crypto/emailHash';
import { createAdminClient } from '@/lib/supabase/admin';
import { allowAll } from '@/lib/ratelimit';
import { issueCode } from '@/lib/auth/otpFlow';
import { findMember } from '@/lib/auth/provision';
import { fail, ipHash, ok, sameOrigin } from '@/lib/http/request';

export const runtime = 'nodejs';

const Body = z.object({ email: z.string().trim().max(254).email(), purpose: z.enum(['user', 'admin']).default('user') });

/** "Forgot password" (also first-time password setup for admins and older accounts). Always answers the same way. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Enter a valid email address.');
  const { email, purpose } = parsed.data;

  const env = serverEnv();
  const emailHash = hashEmail(email, env.EMAIL_PEPPER);
  const ip = ipHash(req.headers, env.EMAIL_PEPPER);
  const allowed = await allowAll([
    { key: `otp_req:email:${emailHash}`, windowSeconds: 600, max: 3 },
    { key: `otp_req:ip:${ip}`, windowSeconds: 600, max: 10 },
  ]);
  if (!allowed) return fail(429, 'rate_limited', 'Too many attempts. Wait a few minutes and try again.');

  const admin = createAdminClient();
  const eligible = purpose === 'admin'
    ? env.ADMIN_EMAIL_HASHES.includes(emailHash)
    : Boolean(await findMember(admin, emailHash));
  if (eligible) {
    await issueCode(admin, { emailHash, purpose: purpose === 'admin' ? 'admin' : 'reset', toEmail: normalizeEmail(email) });
  }
  return ok(); // same answer whether or not the account exists
}
