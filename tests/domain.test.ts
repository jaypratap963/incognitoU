import { describe, expect, it } from 'vitest';
import { ADJECTIVES, ANIMALS, generateAlias } from '@/lib/alias/generate';
import { currentOrNextSession } from '@/lib/domain/nextSession';

describe('alias', () => {
  it('looks like "Quiet Panda"', () => {
    for (let i = 0; i < 100; i++) {
      const [a, b, ...rest] = generateAlias().split(' ');
      expect(rest).toHaveLength(0);
      expect(ADJECTIVES).toContain(a);
      expect(ANIMALS).toContain(b);
    }
  });
});

// IST = UTC+5:30. 2026-12-22 is a Tuesday.
describe('session schedule (Tue/Thu/Sat 8-10pm IST)', () => {
  it('Tuesday 7pm IST -> same-day 8pm start, not live', () => {
    const s = currentOrNextSession(new Date('2026-12-22T13:30:00Z'));
    expect(s.start.toISOString()).toBe('2026-12-22T14:30:00.000Z');
    expect(s.live).toBe(false);
  });
  it('Tuesday 9pm IST -> live, ends 10pm', () => {
    const s = currentOrNextSession(new Date('2026-12-22T15:30:00Z'));
    expect(s.live).toBe(true);
    expect(s.end.toISOString()).toBe('2026-12-22T16:30:00.000Z');
  });
  it('Tuesday 10:30pm IST -> next is Thursday', () => {
    const s = currentOrNextSession(new Date('2026-12-22T17:00:00Z'));
    expect(s.start.toISOString()).toBe('2026-12-24T14:30:00.000Z');
  });
  it('Sunday -> next is Tuesday; IST day rollover handled', () => {
    expect(currentOrNextSession(new Date('2026-12-27T10:00:00Z')).start.toISOString()).toBe('2026-12-29T14:30:00.000Z');
    // 2026-12-26T19:00Z is already Sunday 00:30 IST -> next Tuesday
    expect(currentOrNextSession(new Date('2026-12-26T19:00:00Z')).start.toISOString()).toBe('2026-12-29T14:30:00.000Z');
  });
});
