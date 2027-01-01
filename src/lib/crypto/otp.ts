import { randomInt, timingSafeEqual } from 'node:crypto';
import { hmacHex } from './emailHash';

export type OtpPurpose = 'user' | 'admin' | 'reset';

export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashOtp(pepper: string, purpose: OtpPurpose, emailHash: string, code: string): string {
  return hmacHex(pepper, 'otp', `${purpose}|${emailHash}|${code}`);
}

export function verifyOtp(pepper: string, purpose: OtpPurpose, emailHash: string, code: string, storedHash: string): boolean {
  const a = Buffer.from(hashOtp(pepper, purpose, emailHash, code), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
