import type { SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/config/env';
import { generateCode, hashOtp, verifyOtp, type OtpPurpose } from '@/lib/crypto/otp';
import { otpMail, sendMail } from '@/lib/email/send';

export const OTP_MINUTES = 10;

/** Stores a fresh code (replacing any older one for this email+purpose) and emails it. Returns false if the mail failed. */
export async function issueCode(
  admin: SupabaseClient, p: { emailHash: string; purpose: OtpPurpose; toEmail: string; ageConfirmed?: boolean },
): Promise<boolean> {
  const env = serverEnv();
  const code = generateCode();
  await admin.from('otp_challenges').delete().eq('email_hash', p.emailHash).eq('purpose', p.purpose);
  const { error } = await admin.from('otp_challenges').insert({
    email_hash: p.emailHash, purpose: p.purpose, code_hash: hashOtp(env.EMAIL_PEPPER, p.purpose, p.emailHash, code),
    age_confirmed: Boolean(p.ageConfirmed), expires_at: new Date(Date.now() + OTP_MINUTES * 60_000).toISOString(),
  });
  if (error) return false;
  try {
    await sendMail(otpMail(p.toEmail, code, OTP_MINUTES));
    return true;
  } catch (e) {
    console.error('mail send failed', e instanceof Error ? e.message : 'unknown');
    await admin.from('otp_challenges').delete().eq('email_hash', p.emailHash).eq('purpose', p.purpose);
    return false;
  }
}

/** Checks the code and consumes it (single use). Returns the challenge details, or null for any failure. */
export async function consumeCode(
  admin: SupabaseClient, p: { emailHash: string; purpose: OtpPurpose; code: string },
): Promise<{ ageConfirmed: boolean } | null> {
  const env = serverEnv();
  const { data: ch } = await admin.from('otp_challenges').select('id,code_hash,age_confirmed')
    .eq('email_hash', p.emailHash).eq('purpose', p.purpose).is('consumed_at', null)
    .gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!ch || !verifyOtp(env.EMAIL_PEPPER, p.purpose, p.emailHash, p.code, ch.code_hash as string)) return null;
  const { data: used } = await admin.from('otp_challenges').update({ consumed_at: new Date().toISOString() })
    .eq('id', ch.id).is('consumed_at', null).select('id');
  if (!used || used.length !== 1) return null;
  return { ageConfirmed: Boolean(ch.age_confirmed) };
}
