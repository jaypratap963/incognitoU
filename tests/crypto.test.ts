import { describe, expect, it } from 'vitest';
import { hashEmail, isAllowedDomain, normalizeEmail } from '@/lib/crypto/emailHash';
import { generateCode, hashOtp, verifyOtp } from '@/lib/crypto/otp';

const PEPPER = 'p'.repeat(40);

describe('email normalisation and hashing', () => {
  it('normalises case, whitespace, +tags and unicode forms', () => {
    expect(normalizeEmail('  Alice+spam@Example.EDU ')).toBe('alice@example.edu');
    expect(normalizeEmail('ａlice@example.edu')).toBe('alice@example.edu'); // fullwidth a
  });
  it('rejects malformed addresses', () => {
    expect(() => normalizeEmail('nope')).toThrow();
    expect(() => normalizeEmail('@example.edu')).toThrow();
  });
  it('hash is deterministic, pepper-dependent and never contains the email', () => {
    const a = hashEmail('a@example.edu', PEPPER);
    expect(a).toBe(hashEmail(' A+x@Example.edu', PEPPER));
    expect(a).not.toBe(hashEmail('a@example.edu', 'q'.repeat(40)));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain('example');
  });
  it('domain check is exact (no subdomain or suffix tricks)', () => {
    const allowed = ['example.edu'];
    expect(isAllowedDomain('a@example.edu', allowed)).toBe(true);
    expect(isAllowedDomain('a@mail.example.edu', allowed)).toBe(false);
    expect(isAllowedDomain('a@example.edu.evil.com', allowed)).toBe(false);
    expect(isAllowedDomain('a@evilexample.edu', allowed)).toBe(false);
    expect(isAllowedDomain('garbage', allowed)).toBe(false);
  });
});

describe('otp', () => {
  it('generates 6 digits', () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });
  it('verifies only the right code, email and purpose', () => {
    const h = hashOtp(PEPPER, 'user', 'emailhash', '123456');
    expect(verifyOtp(PEPPER, 'user', 'emailhash', '123456', h)).toBe(true);
    expect(verifyOtp(PEPPER, 'user', 'emailhash', '123457', h)).toBe(false);
    expect(verifyOtp(PEPPER, 'admin', 'emailhash', '123456', h)).toBe(false);
    expect(verifyOtp(PEPPER, 'user', 'other', '123456', h)).toBe(false);
    expect(verifyOtp(PEPPER, 'user', 'emailhash', '123456', 'zz')).toBe(false);
  });
});
