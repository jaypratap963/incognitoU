import { describe, expect, it } from 'vitest';
import { boyPriority, boysAdmittedMax, computeAdmissions, estimateWaitMinutes, type CheckinLite } from '@/lib/domain/quota';

const NOW = Date.parse('2026-12-22T14:30:00Z');
const min = (m: number) => NOW - m * 60_000;

function c(id: string, gender: 'f' | 'm' | 'other', state: CheckinLite['state'], waited = 0, extra: Partial<CheckinLite> = {}): CheckinLite {
  return { userId: id, gender, state, checkedInAt: min(waited), reputation: 50, recentSessions: 0, ...extra };
}

describe('boysAdmittedMax', () => {
  it('is ceil(girls * ratio) without float noise', () => {
    expect(boysAdmittedMax(5, 1.2)).toBe(6);
    expect(boysAdmittedMax(10, 1.2)).toBe(12);
    expect(boysAdmittedMax(3, 1.2)).toBe(4); // 3.6 -> 4
    expect(boysAdmittedMax(1, 1.2)).toBe(2);
    expect(boysAdmittedMax(0, 1.2)).toBe(0);
    expect(boysAdmittedMax(7, 1)).toBe(7);
    expect(boysAdmittedMax(15, 1.2)).toBe(18);
  });
});

describe('boyPriority', () => {
  it('rewards waiting and reputation, penalises recent sessions', () => {
    const base = { checkedInAt: min(10), reputation: 50, recentSessions: 0 };
    expect(boyPriority(base, NOW)).toBeCloseTo(10);
    expect(boyPriority({ ...base, reputation: 100 }, NOW)).toBeCloseTo(20);
    expect(boyPriority({ ...base, reputation: 0 }, NOW)).toBeCloseTo(0);
    expect(boyPriority({ ...base, recentSessions: 2 }, NOW)).toBeCloseTo(-10);
    expect(boyPriority({ ...base, recentSessions: 9 }, NOW)).toBeCloseTo(-20); // penalty is capped
  });
});

describe('computeAdmissions', () => {
  it('admits no boys when no girls are checked in', () => {
    const r = computeAdmissions([c('b1', 'm', 'waiting', 30), c('b2', 'm', 'waiting', 20)], 1.2, NOW);
    expect(r.admit).toEqual([]);
    expect(r.queue).toEqual(['b1', 'b2']);
  });
  it('admits ceil(girls*ratio) boys, longest-waiting first', () => {
    const rows = [
      ...['g1', 'g2', 'g3', 'g4', 'g5'].map((id) => c(id, 'f', 'admitted')),
      ...Array.from({ length: 10 }, (_, i) => c(`b${i}`, 'm', 'waiting', 10 + i)),
    ];
    const r = computeAdmissions(rows, 1.2, NOW);
    expect(r.boysMax).toBe(6);
    expect(r.admit).toEqual(['b9', 'b8', 'b7', 'b6', 'b5', 'b4']);
    expect(r.queue).toEqual(['b3', 'b2', 'b1', 'b0']);
  });
  it('counts already-admitted boys against the cap and ignores girls who left', () => {
    const rows = [
      c('g1', 'f', 'admitted'), c('g2', 'f', 'admitted'), c('g3', 'f', 'left'),
      c('b1', 'm', 'admitted'), c('b2', 'm', 'in_chat'), c('b3', 'm', 'waiting', 5),
    ];
    const r = computeAdmissions(rows, 1.2, NOW); // 2 girls -> max 3, 2 admitted -> 1 slot
    expect(r.openSlots).toBe(1);
    expect(r.admit).toEqual(['b3']);
  });
  it('does not evict boys when girls leave, but admits nobody', () => {
    const rows = [c('g1', 'f', 'admitted'), c('b1', 'm', 'admitted'), c('b2', 'm', 'admitted'), c('b3', 'm', 'waiting')];
    const r = computeAdmissions(rows, 1.2, NOW); // max 2, 2 admitted
    expect(r.openSlots).toBe(0);
    expect(r.admit).toEqual([]);
  });
  it('non-binary users do not affect the ratio', () => {
    const rows = [c('g1', 'f', 'admitted'), c('n1', 'other', 'admitted'), c('n2', 'other', 'admitted'), c('b1', 'm', 'waiting'), c('b2', 'm', 'waiting'), c('b3', 'm', 'waiting')];
    const r = computeAdmissions(rows, 1.2, NOW);
    expect(r.girls).toBe(1);
    expect(r.boysMax).toBe(2);
    expect(r.admit).toHaveLength(2);
  });
  it('reputation and recent sessions reorder the queue', () => {
    const rows = [
      c('g1', 'f', 'admitted'),
      c('veteran', 'm', 'waiting', 20, { recentSessions: 3 }), // 20 - 30 = -10
      c('trusted', 'm', 'waiting', 5, { reputation: 100 }), // 5 + 10 = 15
      c('plain', 'm', 'waiting', 10), // 10
    ];
    const r = computeAdmissions(rows, 2, NOW); // max 2
    expect(r.admit).toEqual(['trusted', 'plain']);
    expect(r.queue).toEqual(['veteran']);
  });
});

describe('estimateWaitMinutes', () => {
  it('is null when no girls checked in recently', () => {
    expect(estimateWaitMinutes({ position: 3, ratio: 1.2, girlCheckinTimes: [min(60)], now: NOW })).toBeNull();
  });
  it('scales with position and girl arrival rate', () => {
    const times = Array.from({ length: 15 }, (_, i) => min(i)); // 1 girl/min
    const near = estimateWaitMinutes({ position: 1, ratio: 1.2, girlCheckinTimes: times, now: NOW })!;
    const far = estimateWaitMinutes({ position: 14, ratio: 1.2, girlCheckinTimes: times, now: NOW })!;
    expect(far).toBeGreaterThan(near);
    expect(far).toBe(10); // ceil(14/1.2)=12 girls at 1/min -> 12 min -> rounded to 10
  });
});
