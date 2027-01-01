import type { Gender } from './quota';

export interface PoolMember {
  userId: string;
  gender: Gender;
  interests: string[];
  intent: 'chat' | 'friends' | 'open';
  idleRounds: number;
  skippedStreak: number;
  priority: number; // boys' queue priority (0 for others)
  trustedOnly?: boolean; // girl chose trusted-only matching tonight
  reputation?: number;
}

export const MAX_IDLE_ROUNDS = 3;
export const SOFT_PROMPT_STREAK = 3;
export const TRUSTED_MIN_REPUTATION = 60;

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function pairScore(a: Pick<PoolMember, 'interests' | 'intent'>, b: Pick<PoolMember, 'interests' | 'intent'>): number {
  const shared = a.interests.filter((i) => b.interests.includes(i)).length;
  const intent = a.intent === b.intent ? 2 : a.intent === 'open' || b.intent === 'open' ? 1 : 0;
  return shared * 3 + intent;
}

export interface MatchingInput {
  pool: PoolMember[];
  /** unordered pairs that must never be matched (either direction) */
  blocked: Set<string>;
  /** pairs already matched recently */
  history: Set<string>;
  /** pairs that obviously know each other, if that data exists */
  known?: Set<string>;
}

export interface MatchingResult {
  pairs: [string, string][];
  /** pool members left without a partner this round */
  unmatched: string[];
  /** girls / non-binary members dropped from the pool after MAX_IDLE_ROUNDS idle rounds */
  paused: string[];
}

/**
 * One matching round. Girls and boys are paired 1:1 (boys in priority order; boys on a skip streak go
 * last), preferring shared interests and intent. Non-binary users match among themselves first; a lone
 * leftover may take a leftover boy or girl. Blocked pairs and previous matches are excluded.
 */
export function planMatching(input: MatchingInput): MatchingResult {
  const known = input.known ?? new Set<string>();
  const ok = (a: PoolMember, b: PoolMember) => {
    const k = pairKey(a.userId, b.userId);
    if (input.blocked.has(k) || input.history.has(k) || known.has(k)) return false;
    // trusted-only: a girl who opted in is only paired with people who have built reputation
    if (a.trustedOnly && (b.reputation ?? 50) < TRUSTED_MIN_REPUTATION) return false;
    if (b.trustedOnly && (a.reputation ?? 50) < TRUSTED_MIN_REPUTATION) return false;
    return true;
  };

  const paused = input.pool.filter((m) => m.gender !== 'm' && m.idleRounds >= MAX_IDLE_ROUNDS).map((m) => m.userId);
  const active = input.pool.filter((m) => !paused.includes(m.userId));

  const girls = active.filter((m) => m.gender === 'f');
  const others = active.filter((m) => m.gender === 'other');
  const boys = active
    .filter((m) => m.gender === 'm')
    .sort((a, b) => {
      const aLast = a.skippedStreak >= SOFT_PROMPT_STREAK ? 1 : 0;
      const bLast = b.skippedStreak >= SOFT_PROMPT_STREAK ? 1 : 0;
      return aLast - bLast || b.priority - a.priority || a.userId.localeCompare(b.userId);
    });

  const used = new Set<string>();
  const pairs: [string, string][] = [];
  const take = (a: PoolMember, b: PoolMember) => {
    used.add(a.userId); used.add(b.userId); pairs.push([a.userId, b.userId]);
  };
  const best = (me: PoolMember, candidates: PoolMember[]): PoolMember | null => {
    let top: PoolMember | null = null; let topScore = -1;
    for (const c of [...candidates].sort((x, y) => y.idleRounds - x.idleRounds || x.userId.localeCompare(y.userId))) {
      if (used.has(c.userId) || !ok(me, c)) continue;
      const s = pairScore(me, c) + c.idleRounds * 0.1; // tie-break towards people who have waited longer
      if (s > topScore) { top = c; topScore = s; }
    }
    return top;
  };

  for (const boy of boys) {
    const g = best(boy, girls);
    if (g) take(boy, g);
  }
  for (const o of [...others].sort((a, b) => b.idleRounds - a.idleRounds || a.userId.localeCompare(b.userId))) {
    if (used.has(o.userId)) continue;
    const partner = best(o, others.filter((x) => x.userId !== o.userId));
    if (partner) take(o, partner);
  }
  for (const o of others) {
    if (used.has(o.userId)) continue;
    const partner = best(o, boys) ?? best(o, girls);
    if (partner) take(o, partner);
  }

  const unmatched = active.filter((m) => !used.has(m.userId)).map((m) => m.userId);
  return { pairs, unmatched, paused };
}
