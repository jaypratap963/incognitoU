import { z } from 'zod';
import { serverEnv } from '@/lib/config/env';
import { hashEmail, normalizeEmail } from '@/lib/crypto/emailHash';
import { sealText } from '@/lib/crypto/vault';
import { createAdminClient } from '@/lib/supabase/admin';
import { allowAll } from '@/lib/ratelimit';
import { consumeCode } from '@/lib/auth/otpFlow';
import { createAdmin, findAdminId, findMember, setPassword, startPasswordSession } from '@/lib/auth/provision';
import { validatePassword } from '@/lib/domain/password';
import { fail, ipHash, ok, sameOrigin } from '@/lib/http/request';

export const runtime = 'nodejs';

const Body = z.object({
  email: z.string().trim().max(254).email(),
  code: z.string().regex(/^\d{6}$/),
  password: z.string().min(1).max(200),
  purpose: z.enum(['user', 'admin']).default('user'),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, 'bad_request', 'Enter the 6-digit code and a new password.');
  const { email, code, password, purpose } = parsed.data;

  const env = serverEnv();
  const emailHash = hashEmail(email, env.EMAIL_PEPPER);
  const ip = ipHash(req.headers, env.EMAIL_PEPPER);
  const allowed = await allowAll([
    { key: `otp_verify:email:${emailHash}`, windowSeconds: 600, max: 5 },
    { key: `otp_verify:ip:${ip}`, windowSeconds: 600, max: 30 },
  ]);
  if (!allowed) return fail(429, 'rate_limited', 'Too many attempts. Request a new code in a few minutes.');

  const pwError = validatePassword(password, email);
  if (pwError) return fail(400, 'weak_password', pwError);

  const admin = createAdminClient();
  const bad = () => fail(400, 'invalid_code', 'That code didn’t work. Check it or request a new one.');

  if (purpose === 'admin') {
    if (!env.ADMIN_EMAIL_HASHES.includes(emailHash)) return bad();
    if (!(await consumeCode(admin, { emailHash, purpose: 'admin', code }))) return bad();
    const existing = await findAdminId(admin, emailHash);
    const id = existing ?? (await createAdmin(admin, { emailHash, domain: env.AUTH_SYNTHETIC_DOMAIN, password }));
    if (existing) await setPassword(admin, existing, password);
    if (!(await startPasswordSession(admin, id, password))) return fail(500, 'server', 'Password saved. Please log in.');
    return ok({ next: '/admin' });
  }

  const member = await findMember(admin, emailHash);
  if (!member) return bad();
  if (!(await consumeCode(admin, { emailHash, purpose: 'reset', code }))) return bad();
  await setPassword(admin, member.id, password);
  if (!member.email_enc) {
    await admin.from('users').update({ email_enc: sealText('email', member.id, normalizeEmail(email)) }).eq('id', member.id);
  }
  if (member.status === 'banned') return fail(403, 'banned', 'This account has been closed. You can appeal.');
  if (!(await startPasswordSession(admin, member.id, password))) return fail(500, 'server', 'Password saved. Please log in.');
  return ok({ next: member.onboarded_at ? '/home' : '/onboarding' });
}
