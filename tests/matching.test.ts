import { describe, expect, it } from 'vitest';
import { pairKey, pairScore, planMatching, type PoolMember } from '@/lib/domain/matching';

const m = (id: string, gender: PoolMember['gender'], extra: Partial<PoolMember> = {}): PoolMember => ({
  userId: id, gender, interests: [], intent: 'open', idleRounds: 0, skippedStreak: 0, priority: 0, ...extra,
});
const none = new Set<string>();

describe('pairScore', () => {
  it('weights shared interests and intent', () => {
    expect(pairScore({ interests: ['a', 'b'], intent: 'chat' }, { interests: ['a', 'b', 'c'], intent: 'chat' })).toBe(8);
    expect(pairScore({ interests: [], intent: 'chat' }, { interests: [], intent: 'open' })).toBe(1);
    expect(pairScore({ interests: [], intent: 'chat' }, { interests: [], intent: 'friends' })).toBe(0);
  });
});

describe('planMatching', () => {
  it('pairs each girl with at most one boy; extra boys stay unmatched', () => {
    const r = planMatching({ pool: [m('g1', 'f'), m('g2', 'f'), m('b1', 'm'), m('b2', 'm'), m('b3', 'm')], blocked: none, history: none });
    expect(r.pairs).toHaveLength(2);
    expect(r.unmatched).toHaveLength(1);
    const all = r.pairs.flat();
    expect(new Set(all).size).toBe(all.length);
  });
  it('prefers shared interests', () => {
    const r = planMatching({
      pool: [m('g1', 'f', { interests: ['music', 'books'] }), m('g2', 'f', { interests: ['gaming'] }),
             m('b1', 'm', { interests: ['gaming'], priority: 9 }), m('b2', 'm', { interests: ['music'], priority: 1 })],
      blocked: none, history: none,
    });
    expect(r.pairs).toContainEqual(['b1', 'g2']);
    expect(r.pairs).toContainEqual(['b2', 'g1']);
  });
  it('never pairs blocked or previously matched people', () => {
    const r = planMatching({
      pool: [m('g1', 'f'), m('b1', 'm'), m('b2', 'm')],
      blocked: new Set([pairKey('g1', 'b1')]), history: new Set([pairKey('g1', 'b2')]),
    });
    expect(r.pairs).toEqual([]);
    expect(r.unmatched.sort()).toEqual(['b1', 'b2', 'g1']);
  });
  it('higher-priority boys are matched first when girls are scarce', () => {
    const r = planMatching({ pool: [m('g1', 'f'), m('b1', 'm', { priority: 5 }), m('b2', 'm', { priority: 30 })], blocked: none, history: none });
    expect(r.pairs).toEqual([['b2', 'g1']]);
  });
  it('a boy on a skip streak goes after the next boy', () => {
    const r = planMatching({
      pool: [m('g1', 'f'), m('streak', 'm', { priority: 99, skippedStreak: 3 }), m('next', 'm', { priority: 1 })],
      blocked: none, history: none,
    });
    expect(r.pairs).toEqual([['next', 'g1']]);
  });
  it('pauses girls idle for 3 rounds but never boys', () => {
    const r = planMatching({ pool: [m('g1', 'f', { idleRounds: 3 }), m('b1', 'm', { idleRounds: 9 })], blocked: none, history: none });
    expect(r.paused).toEqual(['g1']);
    expect(r.pairs).toEqual([]);
    expect(r.unmatched).toEqual(['b1']);
  });
  it('non-binary users match each other, and a lone leftover can take a leftover boy', () => {
    const duo = planMatching({ pool: [m('n1', 'other'), m('n2', 'other'), m('g1', 'f'), m('b1', 'm')], blocked: none, history: none });
    expect(duo.pairs).toContainEqual(['n1', 'n2']);
    expect(duo.pairs).toContainEqual(['b1', 'g1']);
    const lone = planMatching({ pool: [m('n1', 'other'), m('b1', 'm')], blocked: none, history: none });
    expect(lone.pairs).toEqual([['n1', 'b1']]);
    const trio = planMatching({ pool: [m('n1', 'other'), m('n2', 'other'), m('n3', 'other')], blocked: none, history: none });
    expect(trio.pairs).toHaveLength(1);
    expect(trio.unmatched).toHaveLength(1);
  });
  it('handles empty and one-sided pools', () => {
    expect(planMatching({ pool: [], blocked: none, history: none }).pairs).toEqual([]);
    expect(planMatching({ pool: [m('g1', 'f'), m('g2', 'f')], blocked: none, history: none }).pairs).toEqual([]);
  });
});
