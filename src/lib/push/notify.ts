import type { SupabaseClient } from '@supabase/supabase-js';
import { allowAll } from '@/lib/ratelimit';
import { notifyUsers } from './send';

/** Notification texts are deliberately generic: no names, no message content. */
export const notifyMatched = (a: SupabaseClient, ids: string[]) =>
  notifyUsers(a, ids, 'match', { title: 'You’ve been matched', body: 'Someone is waiting to chat.', url: '/chats', tag: 'match' });

export const notifyAdmitted = (a: SupabaseClient, ids: string[]) =>
  notifyUsers(a, ids, 'session', { title: 'You’re in', body: 'A spot opened up. We’re finding your match.', url: '/home', tag: 'admitted' });

export const notifyKeepRequest = (a: SupabaseClient, id: string) =>
  notifyUsers(a, [id], 'keep', { title: 'Someone wants to keep going', body: 'Open Chats to reply.', url: '/chats', tag: 'keep' });

export const notifyCardReady = (a: SupabaseClient, id: string) =>
  notifyUsers(a, [id], 'rewards', { title: 'Your scratch card is ready', body: 'Open Rewards to scratch it.', url: '/rewards', tag: 'card' });

export const notifyPaid = (a: SupabaseClient, id: string) =>
  notifyUsers(a, [id], 'rewards', { title: 'Reward paid', body: 'Your payout has been sent.', url: '/rewards', tag: 'paid' });

/** New-message push: skipped when the person is active right now and limited to one per chat every 2 minutes. */
export async function notifyNewMessage(a: SupabaseClient, matchId: string, sessionId: string, recipientId: string): Promise<void> {
  const { data } = await a.from('session_checkins').select('last_seen_at').eq('session_id', sessionId).eq('user_id', recipientId).maybeSingle();
  if (data && Date.now() - Date.parse(data.last_seen_at as string) < 20_000) return;
  if (!(await allowAll([{ key: `push_msg:${matchId}:${recipientId}`, windowSeconds: 120, max: 1 }]))) return;
  await notifyUsers(a, [recipientId], 'message', { title: 'New message', body: 'Open incognitoU to read it.', url: `/chat/${matchId}`, tag: `msg-${matchId}` });
}

/** "Session soon" (30 min before) and "Session is live", each sent once per session. */
export async function sendSessionReminders(a: SupabaseClient, now = new Date()): Promise<{ soon: number; live: number }> {
  const out = { soon: 0, live: 0 };
  const { data: sessions } = await a.from('sessions').select('id,starts_at,ends_at')
    .gt('ends_at', now.toISOString()).lte('starts_at', new Date(now.getTime() + 35 * 60_000).toISOString());
  for (const s of sessions ?? []) {
    const start = Date.parse(s.starts_at as string);
    const kinds: ('soon' | 'live')[] = [];
    if (start > now.getTime() && start - now.getTime() <= 30 * 60_000) kinds.push('soon');
    if (start <= now.getTime()) kinds.push('live');
    for (const kind of kinds) {
      const { data: claimed } = await a.from('notification_events').upsert({ session_id: s.id, kind }, { onConflict: 'session_id,kind', ignoreDuplicates: true }).select('kind');
      if (!claimed || claimed.length === 0) continue; // already sent
      const { data: subs } = await a.from('push_subscriptions').select('user_id');
      const ids = [...new Set((subs ?? []).map((x) => x.user_id as string))];
      const body = kind === 'soon' ? { title: 'Session starts in 30 minutes', body: 'Check in to get matched tonight.' } : { title: 'Tonight’s session is live', body: 'Check in now to get matched.' };
      out[kind] = await notifyUsers(a, ids, 'session', { ...body, url: '/home', tag: `session-${kind}` });
    }
  }
  return out;
}
