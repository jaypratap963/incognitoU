import type { SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/config/env';
import { computeAdmissions, estimateWaitMinutes } from '@/lib/domain/quota';
import { planRound, type RoundCheckin, type RoundInput } from '@/lib/domain/rounds';
import { SOFT_PROMPT_STREAK, MAX_IDLE_ROUNDS } from '@/lib/domain/matching';
import { isLive, type SessionRow } from './sessions';
import { notifyAdmitted, notifyMatched } from '@/lib/push/notify';

interface SnapshotCheckin {
  user_id: string; state: RoundCheckin['state']; gender: RoundCheckin['gender']; interests: string[];
  intent: RoundCheckin['intent']; reputation: number; checked_in_at: string; last_seen_at: string;
  idle_rounds: number; skipped_streak: number; recent_sessions: number; has_active_match: boolean;
  trusted_only: boolean; boost_minutes: number;
}
interface Snapshot {
  session: SessionRow; now: string; checkins: SnapshotCheckin[]; blocks: [string, string][]; history: [string, string][];
}

export async function loadSnapshot(admin: SupabaseClient, sessionId: string): Promise<Snapshot> {
  const { data, error } = await admin.rpc('snapshot_round', { p_session: sessionId });
  if (error || !data) throw new Error(`snapshot failed: ${error?.message}`);
  return data as Snapshot;
}

export function toRoundInput(s: Snapshot, now: Date): RoundInput {
  return {
    ratio: Number(s.session.boy_quota_ratio),
    now: now.getTime(),
    live: isLive(s.session, now),
    blocks: s.blocks,
    history: s.history,
    checkins: s.checkins.map((c) => ({
      userId: c.user_id, state: c.state, gender: c.gender, interests: c.interests ?? [], intent: c.intent,
      reputation: c.reputation, checkedInAt: Date.parse(c.checked_in_at), lastSeenAt: Date.parse(c.last_seen_at),
      idleRounds: c.idle_rounds, skippedStreak: c.skipped_streak, recentSessions: c.recent_sessions,
      hasActiveMatch: c.has_active_match, trustedOnly: c.trusted_only, boostMinutes: c.boost_minutes,
    })),
  };
}

export interface RoundResult {
  expired: number; left: number; admitted: number; matched: number; girls: number; boys_admitted: number; boys_max: number;
  pairs?: [string, string][]; admitted_ids?: string[];
}

/** Plan with the pure functions, apply atomically in Postgres (which re-checks the quota). */
export async function runRound(admin: SupabaseClient, session: SessionRow, now = new Date()): Promise<RoundResult> {
  const snap = await loadSnapshot(admin, session.id);
  const plan = planRound(toRoundInput(snap, now));
  const { data, error } = await admin.rpc('apply_round', {
    p_session: session.id,
    p_plan: { leave: plan.leave, admit: plan.admit, pairs: plan.pairs, idle_inc: plan.idleInc, priorities: plan.priorities },
  });
  if (error) throw new Error(`apply_round failed: ${error.message}`);
  const result = data as RoundResult;
  if (result.pairs?.length) await notifyMatched(admin, result.pairs.flat());
  if (result.admitted_ids?.length) await notifyAdmitted(admin, result.admitted_ids);
  return result;
}

/** Admission only (no pairing): used right after a check-in so boys get in as soon as a girl does. */
export async function runAdmission(admin: SupabaseClient, session: SessionRow, now = new Date()): Promise<void> {
  const snap = await loadSnapshot(admin, session.id);
  const input = toRoundInput(snap, now);
  const plan = planRound({ ...input, live: false });
  if (plan.admit.length === 0) return;
  const { data, error } = await admin.rpc('apply_round', {
    p_session: session.id, p_plan: { admit: plan.admit, priorities: plan.priorities },
  });
  if (error) throw new Error(`admission failed: ${error.message}`);
  const ids = (data as RoundResult).admitted_ids;
  if (ids?.length) await notifyAdmitted(admin, ids);
}

/** Runs a round at most once per ROUND_SECONDS across all callers (polls, cron, admin button). */
export async function maybeRunRound(admin: SupabaseClient, session: SessionRow): Promise<RoundResult | null> {
  const { data, error } = await admin.rpc('try_acquire_round', {
    p_session: session.id, p_min_seconds: Math.max(5, serverEnv().ROUND_SECONDS - 2),
  });
  if (error || data !== true) return null;
  return runRound(admin, session);
}

// ---------------------------------------------------------------------------

export type CheckinAction = 'in' | 'out' | 'resume';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

const DB_ERRORS: Record<string, [number, string, string]> = {
  not_onboarded: [409, 'not_onboarded', 'Finish setting up your profile first.'],
  not_active: [403, 'not_active', 'This account can’t check in right now.'],
  active_chat: [409, 'active_chat', 'You already have an active chat. Finish or leave it first.'],
  not_checked_in: [409, 'not_checked_in', 'Check in first.'],
  not_member: [404, 'not_found', 'Chat not found.'],
  request_unavailable: [409, 'unavailable', 'That request has expired.'],
  other_busy: [409, 'other_busy', 'They’re in another chat right now.'],
  match_over: [409, 'match_over', 'This chat has ended.'],
};

export function mapDbError(message: string): ApiError {
  const hit = Object.keys(DB_ERRORS).find((k) => message.includes(k));
  if (hit) { const [s, c, m] = DB_ERRORS[hit]!; return new ApiError(s, c, m); }
  return new ApiError(500, 'server', 'Something went wrong. Try again.');
}

export async function applyCheckinAction(admin: SupabaseClient, session: SessionRow, userId: string, action: CheckinAction, trusted = false) {
  if (action === 'in') {
    if (new Date(session.ends_at) <= new Date()) throw new ApiError(409, 'closed', 'This session has ended.');
    const { error } = await admin.rpc('check_in_user', { p_user: userId, p_session: session.id, p_trusted: trusted });
    if (error) throw mapDbError(error.message);
    await runAdmission(admin, session); // a girl checking in can open slots for waiting boys immediately
    return;
  }
  const fn = action === 'out' ? 'check_out_user' : 'resume_user';
  const { error } = await admin.rpc(fn, { p_user: userId, p_session: session.id });
  if (error) throw mapDbError(error.message);
}

// ---------------------------------------------------------------------------

export interface LobbyCheckin {
  state: 'waiting' | 'admitted' | 'in_chat' | 'left';
  paused: boolean;
  softPrompt: boolean;
  queue?: { position: number; total: number; etaMinutes: number | null };
}

export async function describeCheckin(admin: SupabaseClient, session: SessionRow, userId: string, now = new Date()) {
  const { data: row } = await admin.from('session_checkins')
    .select('state,idle_rounds,skipped_streak,users(gender)')
    .eq('session_id', session.id).eq('user_id', userId).maybeSingle();
  if (!row || row.state === 'left') return null;

  const gender = (row.users as unknown as { gender: string } | null)?.gender;
  const out: LobbyCheckin = {
    state: row.state as LobbyCheckin['state'],
    paused: gender !== 'm' && row.state === 'admitted' && (row.idle_rounds as number) >= MAX_IDLE_ROUNDS,
    softPrompt: gender === 'm' && (row.skipped_streak as number) >= SOFT_PROMPT_STREAK,
  };

  if (row.state === 'waiting') {
    const snap = await loadSnapshot(admin, session.id);
    const input = toRoundInput(snap, now);
    const adm = computeAdmissions(input.checkins, input.ratio, now.getTime());
    const idx = adm.queue.indexOf(userId);
    out.queue = {
      position: idx >= 0 ? idx + 1 : 1,
      total: adm.queue.length,
      etaMinutes: estimateWaitMinutes({
        position: idx >= 0 ? idx + 1 : 1, ratio: input.ratio, now: now.getTime(),
        girlCheckinTimes: input.checkins.filter((c) => c.gender === 'f').map((c) => c.checkedInAt),
      }),
    };
  }
  return out;
}
