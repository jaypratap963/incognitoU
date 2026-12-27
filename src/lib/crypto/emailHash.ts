import { createHmac } from 'node:crypto';

/** Lowercase, NFKC, trim, strip +tag. Throws on malformed input. */
export function normalizeEmail(raw: string): string {
  const s = raw.normalize('NFKC').trim().toLowerCase();
  const at = s.lastIndexOf('@');
  if (at < 1 || at === s.length - 1) throw new Error('invalid email');
  let local = s.slice(0, at);
  const domain = s.slice(at + 1);
  const plus = local.indexOf('+');
  if (plus > 0) local = local.slice(0, plus);
  return `${local}@${domain}`;
}

export function emailDomain(normalized: string): string {
  return normalized.slice(normalized.lastIndexOf('@') + 1);
}

/** Exact domain match only (no subdomain wildcards). */
export function isAllowedDomain(email: string, allowed: string[]): boolean {
  try {
    return allowed.includes(emailDomain(normalizeEmail(email)));
  } catch {
    return false;
  }
}

export function hmacHex(pepper: string, label: string, value: string): string {
  return createHmac('sha256', pepper).update(`${label}|${value}`).digest('hex');
}

/** The only form of the email we ever persist. */
export function hashEmail(email: string, pepper: string): string {
  return hmacHex(pepper, 'email', normalizeEmail(email));
}

export function hashIp(ip: string, pepper: string): string {
  return hmacHex(pepper, 'ip', ip).slice(0, 32);
}
