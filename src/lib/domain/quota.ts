export type Gender = 'f' | 'm' | 'other';
export type CheckinState = 'waiting' | 'admitted' | 'in_chat' | 'left';

export interface CheckinLite {
  userId: string;
  state: CheckinState;
  gender: Gender;
  checkedInAt: number; // epoch ms
  reputation: number; // 0..100, default 50
  recentSessions: number; // sessions attended in the last 7 days (excluding this one)
  boostMinutes?: number; // queue-priority perk earned from rewards
}

/** ceil(girls * ratio), safe against float noise (5 * 1.2 must be 6, not 7). */
export function boysAdmittedMax(girlsCheckedIn: number, ratio: number): number {
  return Math.ceil(Number((girlsCheckedIn * ratio).toFixed(6)));
}

/** Boys' queue priority: minutes waited + reputation bonus - recent-session penalty. Higher goes first. */
export function boyPriority(c: Pick<CheckinLite, 'checkedInAt' | 'reputation' | 'recentSessions' | 'boostMinutes'>, now: number): number {
  const minutesWaited = Math.max(0, (now - c.checkedInAt) / 60_000);
  const reputationBonus = (c.reputation - 50) / 5; // rep 100 => +10 min, rep 0 => -10 min
  const recentSessionPenalty = 10 * Math.min(Math.max(c.recentSessions, 0), 3);
  return minutesWaited + reputationBonus - recentSessionPenalty + (c.boostMinutes ?? 0);
}

export interface AdmissionResult {
  girls: number;
  boysAdmitted: number;
  boysMax: number;
  openSlots: number;
  /** boys to admit now, in priority order */
  admit: string[];
  /** boys still waiting after this admission, best first (index 0 = position 1) */
  queue: string[];
  priorities: Record<string, number>;
}

/**
 * Girls-first admission. Girls (and non-binary users) are admitted freely; boys only up to
 * ceil(girls * ratio), where "girls" = girls checked in and not left, and boys count once admitted.
 */
export function computeAdmissions(checkins: CheckinLite[], ratio: number, now: number): AdmissionResult {
  const girls = checkins.filter((c) => c.gender === 'f' && c.state !== 'left').length;
  const boysAdmitted = checkins.filter((c) => c.gender === 'm' && (c.state === 'admitted' || c.state === 'in_chat')).length;
  const boysMax = boysAdmittedMax(girls, ratio);
  const openSlots = Math.max(0, boysMax - boysAdmitted);

  const priorities: Record<string, number> = {};
  const waiting = checkins.filter((c) => c.gender === 'm' && c.state === 'waiting');
  for (const c of waiting) priorities[c.userId] = boyPriority(c, now);
  const sorted = [...waiting].sort(
    (a, b) =>
      (priorities[b.userId]! - priorities[a.userId]!) ||
      (a.checkedInAt - b.checkedInAt) ||
      a.userId.localeCompare(b.userId),
  );
  const admit = sorted.slice(0, openSlots).map((c) => c.userId);
  const queue = sorted.slice(openSlots).map((c) => c.userId);
  return { girls, boysAdmitted, boysMax, openSlots, admit, queue, priorities };
}

/**
 * Rough "next opening in about N min" for a boy at `position` (1 = next). Each new girl opens ~ratio slots.
 * Returns null when no girls checked in recently (we say "when more girls check in").
 */
export function estimateWaitMinutes(opts: {
  position: number;
  ratio: number;
  girlCheckinTimes: number[];
  now: number;
  lookbackMinutes?: number;
}): number | null {
  const lookback = opts.lookbackMinutes ?? 15;
  const recent = opts.girlCheckinTimes.filter((t) => opts.now - t <= lookback * 60_000).length;
  if (recent === 0) return null;
  const girlsPerMinute = recent / lookback;
  const girlsNeeded = Math.ceil(opts.position / opts.ratio);
  const minutes = girlsNeeded / girlsPerMinute;
  return Math.min(180, Math.max(1, Math.round(minutes / 5) * 5 || 1));
}
