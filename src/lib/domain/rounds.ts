import { computeAdmissions, boyPriority, type CheckinState, type Gender } from './quota';
import { pairKey, planMatching, MAX_IDLE_ROUNDS, type PoolMember } from './matching';

export interface RoundCheckin {
  userId: string;
  state: CheckinState;
  gender: Gender;
  interests: string[];
  intent: 'chat' | 'friends' | 'open';
  reputation: number;
  checkedInAt: number;
  lastSeenAt: number;
  idleRounds: number;
  skippedStreak: number;
  recentSessions: number;
  hasActiveMatch: boolean;
  trustedOnly?: boolean;
  boostMinutes?: number;
}

export interface RoundInput {
  ratio: number;
  now: number;
  /** matching only happens while the session is live; admission can happen earlier */
  live: boolean;
  checkins: RoundCheckin[];
  blocks: [string, string][];
  history: [string, string][];
}

export interface RoundPlan {
  leave: string[];
  admit: string[];
  pairs: [string, string][];
  idleInc: string[];
  priorities: Record<string, number>;
}

export const STALE_MS = 3 * 60_000; // no heartbeat for 3 min => treated as gone
export const FRESH_MS = 90_000; // must have been seen within 90 s to be matched

/** Pure: snapshot in, plan out. The database re-validates the plan atomically (apply_round). */
export function planRound(input: RoundInput): RoundPlan {
  const { now } = input;

  const leave = input.checkins
    .filter((c) => c.state !== 'left' && !c.hasActiveMatch && now - c.lastSeenAt > STALE_MS)
    .map((c) => c.userId);
  const gone = new Set(leave);
  const present = input.checkins.filter((c) => !gone.has(c.userId));

  const adm = computeAdmissions(present, input.ratio, now);
  const admitNow = new Set(adm.admit);

  const plan: RoundPlan = { leave, admit: adm.admit, pairs: [], idleInc: [], priorities: adm.priorities };
  if (!input.live) return plan;

  const pool: PoolMember[] = present
    .filter((c) => (c.state === 'admitted' || admitNow.has(c.userId)) && !c.hasActiveMatch && now - c.lastSeenAt <= FRESH_MS)
    .map((c) => ({
      userId: c.userId, gender: c.gender, interests: c.interests, intent: c.intent,
      idleRounds: c.idleRounds, skippedStreak: c.skippedStreak,
      priority: c.gender === 'm' ? boyPriority(c, now) : 0,
      trustedOnly: c.trustedOnly, reputation: c.reputation,
    }));

  const res = planMatching({
    pool,
    blocked: new Set(input.blocks.map(([a, b]) => pairKey(a, b))),
    history: new Set(input.history.map(([a, b]) => pairKey(a, b))),
  });
  plan.pairs = res.pairs;
  // Paused (girls/other idle >= 3 rounds) stay paused; everyone else unmatched gets one more idle round.
  plan.idleInc = res.unmatched;
  return plan;
}

export { MAX_IDLE_ROUNDS };
