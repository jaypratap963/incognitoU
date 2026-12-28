import { describe, expect, it } from 'vitest';
import { boysAdmittedMax } from '@/lib/domain/quota';
import { pairKey } from '@/lib/domain/matching';
import { planRound, type RoundCheckin } from '@/lib/domain/rounds';

// Seeded PRNG so the scripted scenario is reproducible.
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}
const INTERESTS = ['music', 'books', 'gaming', 'travel', 'cricket', 'food'];

/** In-memory twin of public.apply_round, used to prove the whole pipeline keeps the ratio. */
class World {
  rows = new Map<string, RoundCheckin>();
  matches: { a: string; b: string; endsAt: number }[] = [];
  everMatched = new Set<string>();
  blocked = new Set<string>();
  now = Date.parse('2026-12-22T14:30:00Z');
  ratio = 1.2;

  girls() { return [...this.rows.values()].filter((r) => r.gender === 'f' && r.state !== 'left').length; }
  boysAdmitted() { return [...this.rows.values()].filter((r) => r.gender === 'm' && (r.state === 'admitted' || r.state === 'in_chat')).length; }
  active(id: string) { return this.matches.some((m) => m.endsAt > this.now && (m.a === id || m.b === id)); }

  checkIn(id: string, gender: 'f' | 'm' | 'other', rnd: () => number) {
    this.rows.set(id, {
      userId: id, gender, state: gender === 'm' ? 'waiting' : 'admitted',
      interests: INTERESTS.filter(() => rnd() < 0.3), intent: (['chat', 'friends', 'open'] as const)[Math.floor(rnd() * 3)]!,
      reputation: 50, checkedInAt: this.now, lastSeenAt: this.now, idleRounds: 0, skippedStreak: 0, recentSessions: 0, hasActiveMatch: false,
    });
  }

  round() {
    for (const r of this.rows.values()) r.hasActiveMatch = this.active(r.userId);
    const plan = planRound({
      ratio: this.ratio, now: this.now, live: true,
      checkins: [...this.rows.values()].map((r) => ({ ...r })),
      blocks: [...this.blocked].map((k) => k.split('|') as [string, string]),
      history: [...this.everMatched].map((k) => k.split('|') as [string, string]),
    });
    for (const id of plan.leave) { const r = this.rows.get(id)!; if (!r.hasActiveMatch) r.state = 'left'; }
    const max = boysAdmittedMax(this.girls(), this.ratio);
    let boys = this.boysAdmitted();
    for (const id of plan.admit) {
      const r = this.rows.get(id)!;
      if (boys >= max) break;
      if (r.state === 'waiting') { r.state = 'admitted'; boys++; }
    }
    for (const [a, b] of plan.pairs) {
      const ra = this.rows.get(a)!, rb = this.rows.get(b)!;
      if (ra.state === 'admitted' && rb.state === 'admitted' && !this.active(a) && !this.active(b)) {
        this.matches.push({ a, b, endsAt: this.now + 24 * 3_600_000 });
        ra.state = rb.state = 'in_chat'; ra.idleRounds = rb.idleRounds = 0;
        this.everMatched.add(pairKey(a, b));
      }
    }
    for (const id of plan.idleInc) { const r = this.rows.get(id)!; if (r.state === 'admitted') r.idleRounds++; }
    for (const r of this.rows.values()) r.lastSeenAt = this.now; // everyone keeps their app open
  }

  endChat(i: number, skipBy: 'a' | 'b' | null) {
    const m = this.matches[i]!;
    m.endsAt = this.now;
    const ra = this.rows.get(m.a)!, rb = this.rows.get(m.b)!;
    // skipper returns to the pool, the other decides (here: also re-queues)
    ra.state = 'admitted'; rb.state = 'admitted';
    if (skipBy) { const loser = this.rows.get(skipBy === 'a' ? m.b : m.a)!; if (loser.gender === 'm') loser.skippedStreak++; }
  }
}

describe('scripted evening: girls-first ratio', () => {
  it('never exceeds ceil(girls*ratio) boys and settles between 1:1 and 1.2:1', () => {
    const rnd = rng(42);
    const w = new World();
    let girlN = 0, boyN = 0;
    const history: { girls: number; boys: number }[] = [];

    // 90 minutes: boys flood in first, girls trickle in; some chats end early.
    for (let minute = 0; minute < 90; minute++) {
      w.now += 60_000;
      if (minute < 20) for (let i = 0; i < 3; i++) w.checkIn(`b${boyN++}`, 'm', rnd);
      if (minute % 2 === 0 && girlN < 30) w.checkIn(`g${girlN++}`, 'f', rnd);
      if (minute % 15 === 0 && minute > 0) w.checkIn(`n${minute}`, 'other', rnd);
      w.round();

      const girls = w.girls(), boys = w.boysAdmitted();
      expect(boys).toBeLessThanOrEqual(boysAdmittedMax(girls, w.ratio)); // the core promise, every single minute
      history.push({ girls, boys });

      // some chats end by skip a few minutes after starting
      w.matches.forEach((m, i) => { if (m.endsAt > w.now && rnd() < 0.15) w.endChat(i, rnd() < 0.5 ? 'a' : 'b'); });
    }

    const last = history.at(-1)!;
    expect(last.girls).toBe(30);
    expect(last.boys).toBeGreaterThanOrEqual(last.girls); // >= 1:1 because 60 boys are waiting
    expect(last.boys).toBeLessThanOrEqual(Math.ceil(last.girls * 1.2));
    // nobody is in two active chats, and nobody was matched with the same person twice
    const active = w.matches.filter((m) => m.endsAt > w.now).flatMap((m) => [m.a, m.b]);
    expect(new Set(active).size).toBe(active.length);
    expect(w.everMatched.size).toBe(w.matches.length);
  });

  it('holds the cap when girls leave mid-session (no new admissions, nobody evicted)', () => {
    const rnd = rng(7);
    const w = new World();
    for (let i = 0; i < 10; i++) w.checkIn(`g${i}`, 'f', rnd);
    for (let i = 0; i < 30; i++) w.checkIn(`b${i}`, 'm', rnd);
    w.now += 60_000; w.round();
    expect(w.boysAdmitted()).toBe(12);
    for (let i = 0; i < 6; i++) w.rows.get(`g${i}`)!.state = 'left';
    const before = w.boysAdmitted();
    w.now += 60_000; w.round();
    expect(w.boysAdmitted()).toBe(before); // 4 girls -> cap 5, but nobody is removed and nobody new joins
    expect(w.boysAdmitted()).toBeGreaterThan(boysAdmittedMax(w.girls(), 1.2) - 1);
  });

  it('blocked pairs are never matched', () => {
    const rnd = rng(3);
    const w = new World();
    w.checkIn('g1', 'f', rnd); w.checkIn('b1', 'm', rnd); w.checkIn('b2', 'm', rnd);
    w.blocked.add(pairKey('g1', 'b1'));
    for (let i = 0; i < 5; i++) { w.now += 60_000; w.round(); }
    expect(w.everMatched.has(pairKey('g1', 'b1'))).toBe(false);
    expect(w.everMatched.has(pairKey('g1', 'b2'))).toBe(true);
  });

  it('drops an unmatched girl from the pool after 3 idle rounds', () => {
    const rnd = rng(5);
    const w = new World();
    w.checkIn('g1', 'f', rnd); // no boys around
    for (let i = 0; i < 5; i++) { w.now += 60_000; w.round(); }
    expect(w.rows.get('g1')!.idleRounds).toBe(3);
    w.checkIn('b1', 'm', rnd); w.rows.get('b1')!.state = 'admitted';
    w.now += 60_000; w.round();
    expect(w.everMatched.size).toBe(0); // paused until she taps "keep looking"
    w.rows.get('g1')!.idleRounds = 0;
    w.now += 60_000; w.round();
    expect(w.everMatched.size).toBe(1);
  });
});
