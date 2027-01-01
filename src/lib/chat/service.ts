import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { messageKey, publicEnv, serverEnv } from '@/lib/config/env';
import { decryptMessage, encryptMessage, fromPgBytea, toPgBytea } from '@/lib/crypto/messageCipher';
import { revealStatus, type RevealStatus } from '@/lib/domain/reveal';
import { allowAll } from '@/lib/ratelimit';
import { ApiError, mapDbError } from '@/lib/session/service';
import { screenMessage } from '@/lib/safety/service';
import { notifyKeepRequest } from '@/lib/push/notify';

export const MAX_MESSAGE_CHARS = 500;

export interface MatchRow {
  id: string; session_id: string; user_a: string; user_b: string; state: 'open' | 'extended' | 'ended';
  expires_at: string; created_at: string; a_keep: boolean; b_keep: boolean;
  a_reveal_at: string | null; b_reveal_at: string | null; revealed_at: string | null;
  ended_by: string | null; end_reason: string | null; ended_at: string | null;
}

export interface MemberMatch { m: MatchRow; side: 'a' | 'b'; otherId: string }

/** Loads a match only if `userId` is one of its two members. Non-members get a plain 404. */
export async function getMatchForMember(admin: SupabaseClient, matchId: string, userId: string): Promise<MemberMatch> {
  const load = async () => {
    const { data } = await admin.from('matches').select('*').eq('id', matchId).maybeSingle();
    return data as MatchRow | null;
  };
  let m = await load();
  if (!m || (m.user_a !== userId && m.user_b !== userId)) throw new ApiError(404, 'not_found', 'Chat not found.');
  if (m.state !== 'ended' && new Date(m.expires_at) <= new Date()) {
    await admin.rpc('end_match', { p_match: matchId, p_actor: null, p_reason: 'expired' });
    m = (await load()) ?? m;
  }
  const side = m.user_a === userId ? 'a' : 'b';
  return { m, side, otherId: side === 'a' ? m.user_b : m.user_a };
}

export async function getActiveMatchId(admin: SupabaseClient, userId: string): Promise<{ id: string; expires_at: string; state: string } | null> {
  const { data } = await admin.from('matches').select('id,expires_at,state')
    .in('state', ['open', 'extended']).gt('expires_at', new Date().toISOString())
    .or(`user_a.eq.${userId},user_b.eq.${userId}`).limit(1);
  return (data?.[0] as { id: string; expires_at: string; state: string } | undefined) ?? null;
}

export interface ChatMessage { id: string; side: 'a' | 'b'; text: string; at: string }

export async function listMessages(admin: SupabaseClient, match: MatchRow, after?: string): Promise<ChatMessage[]> {
  const key = messageKey();
  let q = admin.from('messages').select('id,sender_id,body_enc,created_at').eq('match_id', match.id)
    .order('created_at', { ascending: true }).limit(300);
  if (after) q = q.gt('created_at', after);
  const { data, error } = await q;
  if (error) throw new ApiError(500, 'server', 'Could not load messages.');
  return (data ?? []).map((r) => {
    let text = '[unreadable]';
    try { text = decryptMessage(key, match.id, r.id as string, fromPgBytea(r.body_enc as string)); } catch { /* keep placeholder */ }
    return { id: r.id as string, side: (r.sender_id === match.user_a ? 'a' : 'b') as 'a' | 'b', text, at: r.created_at as string };
  });
}

/** Server-side broadcast over Realtime REST (private channel; only the two members may listen). */
export async function broadcast(matchId: string, event: 'msg' | 'state', payload: Record<string, unknown>): Promise<void> {
  try {
    const url = publicEnv().NEXT_PUBLIC_SUPABASE_URL;
    const key = serverEnv().SUPABASE_SERVICE_ROLE_KEY;
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ topic: `match:${matchId}`, event, payload, private: true }] }),
    });
  } catch {
    /* clients also poll, so a failed broadcast only delays delivery */
  }
}

export async function sendMessage(admin: SupabaseClient, mm: MemberMatch, userId: string, rawText: string): Promise<ChatMessage> {
  const text = rawText.replace(/\r\n/g, '\n').trim();
  if (!text) throw new ApiError(400, 'empty', 'Write something first.');
  if (text.length > MAX_MESSAGE_CHARS) throw new ApiError(400, 'too_long', `Keep it under ${MAX_MESSAGE_CHARS} characters.`);
  if (mm.m.state === 'ended') throw new ApiError(409, 'match_over', 'This chat has ended.');
  await screenMessage(admin, mm.m, userId, mm.otherId, text);

  const ok = await allowAll([
    { key: `msg:user:${userId}`, windowSeconds: 60, max: 30 },
    { key: `msg:match:${mm.m.id}`, windowSeconds: 60, max: 60 },
  ]);
  if (!ok) throw new ApiError(429, 'rate_limited', 'Slow down a little.');

  const id = randomUUID();
  const blob = encryptMessage(messageKey(), mm.m.id, id, text);
  const { data, error } = await admin.from('messages')
    .insert({ id, match_id: mm.m.id, sender_id: userId, body_enc: toPgBytea(blob) })
    .select('created_at').single();
  if (error || !data) throw new ApiError(500, 'server', 'Could not send. Try again.');

  await admin.rpc('bump_msgs', { p_match: mm.m.id, p_side: mm.side });
  const msg: ChatMessage = { id, side: mm.side, text, at: data.created_at as string };
  await broadcast(mm.m.id, 'msg', msg as unknown as Record<string, unknown>);
  return msg;
}

export type MatchAction = 'skip' | 'leave' | 'block' | 'keep' | 'reveal';

export async function runMatchAction(admin: SupabaseClient, mm: MemberMatch, userId: string, action: MatchAction) {
  const id = mm.m.id;
  if (action === 'skip' || action === 'leave') {
    const { error } = await admin.rpc('end_match', { p_match: id, p_actor: userId, p_reason: action });
    if (error) throw mapDbError(error.message);
  } else if (action === 'block') {
    await admin.from('blocks').upsert({ blocker: userId, blocked: mm.otherId }, { onConflict: 'blocker,blocked', ignoreDuplicates: true });
    const { error } = await admin.rpc('end_match', { p_match: id, p_actor: userId, p_reason: 'block' });
    if (error) throw mapDbError(error.message);
  } else if (action === 'keep') {
    const { data, error } = await admin.rpc('keep_going', { p_match: id, p_user: userId });
    if (error) throw mapDbError(error.message);
    const r = data as { state: string; newly: boolean };
    if (r.newly && r.state === 'open') await notifyKeepRequest(admin, mm.otherId);
  } else {
    const { error } = await admin.rpc('tap_reveal', { p_match: id, p_user: userId, p_window_seconds: serverEnv().REVEAL_WINDOW_SECONDS });
    if (error) throw mapDbError(error.message);
  }
  await broadcast(id, 'state', { action });
}

export interface ChatView {
  match: {
    id: string; side: 'a' | 'b'; state: 'open' | 'extended' | 'ended'; expiresAt: string; otherAlias: string;
    iKeep: boolean; theyKeep: boolean; reveal: RevealStatus;
    ended: { reason: string; byMe: boolean } | null;
  };
  profile: { firstName: string | null; about: string | null; interests: string[]; intent: string } | null;
  messages: ChatMessage[];
}

export async function buildChatView(admin: SupabaseClient, mm: MemberMatch, userId: string, after?: string): Promise<ChatView> {
  const { m, side, otherId } = mm;
  const mine = side === 'a';
  const { data: other } = await admin.from('users').select('alias,first_name,about,interests,intent').eq('id', otherId).maybeSingle();
  const reveal = revealStatus({
    myAt: ts(mine ? m.a_reveal_at : m.b_reveal_at), theirAt: ts(mine ? m.b_reveal_at : m.a_reveal_at),
    revealedAt: ts(m.revealed_at), now: Date.now(), windowMs: serverEnv().REVEAL_WINDOW_SECONDS * 1000,
  });
  return {
    match: {
      id: m.id, side, state: m.state, expiresAt: m.expires_at, otherAlias: (other?.alias as string) ?? 'Someone',
      iKeep: mine ? m.a_keep : m.b_keep, theyKeep: mine ? m.b_keep : m.a_keep, reveal,
      ended: m.state === 'ended' ? { reason: m.end_reason ?? 'leave', byMe: m.ended_by === userId } : null,
    },
    // Profile details exist in this response ONLY after a mutual reveal.
    profile: reveal === 'revealed' && other
      ? { firstName: (other.first_name as string | null) ?? null, about: (other.about as string | null) ?? null,
          interests: (other.interests as string[]) ?? [], intent: other.intent as string }
      : null,
    messages: await listMessages(admin, m, after),
  };
}

const ts = (s: string | null) => (s ? Date.parse(s) : null);
