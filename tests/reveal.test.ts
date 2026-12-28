import { describe, expect, it } from 'vitest';
import { formatRemaining, revealStatus } from '@/lib/domain/reveal';
import { decryptMessage, encryptMessage, fromPgBytea, parseMessageKey, toPgBytea } from '@/lib/crypto/messageCipher';
import { randomBytes, randomUUID } from 'node:crypto';

const W = 120_000;
describe('revealStatus', () => {
  it('needs both taps inside the window', () => {
    expect(revealStatus({ myAt: null, theirAt: null, revealedAt: null, now: 1000, windowMs: W })).toBe('none');
    expect(revealStatus({ myAt: 900, theirAt: null, revealedAt: null, now: 1000, windowMs: W })).toBe('pending_mine');
    expect(revealStatus({ myAt: null, theirAt: 900, revealedAt: null, now: 1000, windowMs: W })).toBe('pending_theirs');
    expect(revealStatus({ myAt: 1, theirAt: null, revealedAt: null, now: 1 + W + 1, windowMs: W })).toBe('none');
    expect(revealStatus({ myAt: 1, theirAt: 2, revealedAt: 2, now: 99_999_999, windowMs: W })).toBe('revealed');
  });
});
describe('formatRemaining', () => {
  it('formats hours and minutes', () => {
    expect(formatRemaining(0)).toBe('ended');
    expect(formatRemaining(23 * 3_600_000 + 5 * 60_000)).toBe('23h 5m left');
    expect(formatRemaining(30_000)).toBe('1m left');
  });
});

describe('message cipher', () => {
  const key = parseMessageKey(randomBytes(32).toString('base64'));
  const match = randomUUID();
  const id = randomUUID();
  it('round-trips unicode and never stores plaintext', () => {
    const text = 'hello 👋 kya haal hai?';
    const blob = encryptMessage(key, match, id, text);
    expect(blob.includes(Buffer.from('hello'))).toBe(false);
    expect(decryptMessage(key, match, id, fromPgBytea(toPgBytea(blob)))).toBe(text);
  });
  it('is bound to its match and message id and detects tampering', () => {
    const blob = encryptMessage(key, match, id, 'secret');
    expect(() => decryptMessage(key, randomUUID(), id, blob)).toThrow();
    expect(() => decryptMessage(key, match, randomUUID(), blob)).toThrow();
    const bad = Buffer.from(blob); bad[bad.length - 1] = (bad[bad.length - 1] ?? 0) ^ 1;
    expect(() => decryptMessage(key, match, id, bad)).toThrow();
    expect(() => decryptMessage(parseMessageKey(randomBytes(32).toString('base64')), match, id, blob)).toThrow();
  });
  it('uses a fresh IV every time', () => {
    const a = encryptMessage(key, match, id, 'same'); const b = encryptMessage(key, match, id, 'same');
    expect(a.equals(b)).toBe(false);
  });
  it('rejects bad keys', () => {
    expect(() => parseMessageKey(undefined)).toThrow();
    expect(() => parseMessageKey('c2hvcnQ=')).toThrow();
  });
});
