export type RevealStatus = 'none' | 'pending_mine' | 'pending_theirs' | 'revealed';

/**
 * Mutual reveal: both people must tap within `windowMs` of each other.
 * Mirrors public.tap_reveal in the database; used to render the UI state.
 */
export function revealStatus(opts: {
  myAt: number | null;
  theirAt: number | null;
  revealedAt: number | null;
  now: number;
  windowMs: number;
}): RevealStatus {
  if (opts.revealedAt !== null) return 'revealed';
  const live = (t: number | null) => t !== null && opts.now - t <= opts.windowMs;
  if (live(opts.myAt)) return 'pending_mine';
  if (live(opts.theirAt)) return 'pending_theirs';
  return 'none';
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'ended';
  const m = Math.floor(ms / 60_000);
  const h = Math.floor(m / 60);
  if (h >= 1) return `${h}h ${m % 60}m left`;
  return `${Math.max(1, m)}m left`;
}
