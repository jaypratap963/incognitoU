import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { messageKey } from '@/lib/config/env';
import { decryptMessage, fromPgBytea } from '@/lib/crypto/messageCipher';
import { sealText } from '@/lib/crypto/vault';
import { checkMessage, type FilterTerm } from '@/lib/domain/filter';
import { reasonSeverity } from '@/lib/domain/strikes';
import { allowAll } from '@/lib/ratelimit';
import { ApiError } from '@/lib/session/service';
import type { MatchRow } from '@/lib/chat/service';

let cache: { at: number; terms: FilterTerm[] } | null = null;

export async function loadTerms(admin: SupabaseClient): Promise<FilterTerm[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.terms;
  const { data } = await admin.from('filter_terms').select('term,category,action,severity');
  cache = { at: Date.now(), terms: (data ?? []) as FilterTerm[] };
  return cache.terms;
}
export const clearTermCache = () => { cache = null; };

export interface SnapshotLine { who: 'reporter' | 'reported' | 'sender' | 'other'; text: string; at: string; blocked?: boolean }

/** Last 30 messages of a chat, decrypted. Only ever stored again in encrypted form. */
async function lastMessages(admin: SupabaseClient, m: MatchRow, n = 30): Promise<{ sender: string; text: string; at: string }[]> {
  const { data } = await admin.from('messages').select('id,sender_id,body_enc,created_at').eq('match_id', m.id)
    .order('created_at', { ascending: false }).limit(n);
  const key = messageKey();
  return (data ?? []).reverse().map((r) => {
    let text = '[unreadable]';
    try { text = decryptMessage(key, m.id, r.id as string, fromPgBytea(r.body_enc as string)); } catch { /* keep placeholder */ }
    return { sender: r.sender_id as string, text, at: r.created_at as string };
  });
}

async function insertReport(admin: SupabaseClient, r: {
  matchId: string; reporter: string | null; reported: string; reason: string; severity: 'normal' | 'high';
  source: 'user' | 'auto'; details?: string | null; lines: SnapshotLine[];
}): Promise<string | null> {
  const id = randomUUID();
  const { error } = await admin.from('reports').insert({
    id, match_id: r.matchId, reporter: r.reporter, reported: r.reported, reason: r.reason, severity: r.severity,
    source: r.source, details: r.details ?? null, snapshot_enc: sealText('snapshot', id, JSON.stringify(r.lines)),
  });
  if (error) {
    if (error.code === '23505') return null; // an identical open auto-flag already exists
    throw new ApiError(500, 'server', 'Could not file the report. Try again.');
  }
  return id;
}

/** Runs the chat filter. Throws ApiError(422) when the message must not be delivered. */
export async function screenMessage(admin: SupabaseClient, m: MatchRow, senderId: string, otherId: string, text: string): Promise<void> {
  const result = checkMessage(text, await loadTerms(admin));
  if (result.ok && !result.flag) return;

  if (result.ok && result.flag) { // delivered, but queued for review
    const prior = await lastMessages(admin, m);
    await insertReport(admin, {
      matchId: m.id, reporter: null, reported: senderId, reason: `${result.flag.category}_filter`, severity: result.flag.severity, source: 'auto',
      lines: [...prior.map((x) => ({ who: (x.sender === senderId ? 'sender' : 'other') as 'sender' | 'other', text: x.text, at: x.at })),
              { who: 'sender', text, at: new Date().toISOString() }],
    });
    return;
  }
  if (result.ok) return;

  // Blocked. Threats report immediately; repeated blocked attempts report too. Contact details are not punished.
  const repeated = result.kind === 'term' ? !(await allowAll([{ key: `filter_hits:${senderId}`, windowSeconds: 600, max: 4 }])) : false;
  if (result.severity === 'high' || repeated) {
    const prior = await lastMessages(admin, m);
    await insertReport(admin, {
      matchId: m.id, reporter: null, reported: senderId, reason: `${result.category}_filter`, severity: result.severity, source: 'auto',
      lines: [...prior.map((x) => ({ who: (x.sender === senderId ? 'sender' : 'other') as 'sender' | 'other', text: x.text, at: x.at })),
              { who: 'sender', text, at: new Date().toISOString(), blocked: true }],
    });
  }
  void otherId;
  throw new ApiError(422, 'filtered', result.message);
}

export async function fileUserReport(admin: SupabaseClient, m: MatchRow, reporterId: string, reportedId: string, reason: string, details: string | null) {
  const prior = await lastMessages(admin, m);
  const id = await insertReport(admin, {
    matchId: m.id, reporter: reporterId, reported: reportedId, reason, severity: reasonSeverity(reason), source: 'user', details,
    lines: prior.map((x) => ({ who: (x.sender === reporterId ? 'reporter' : 'reported') as 'reporter' | 'reported', text: x.text, at: x.at })),
  });
  await admin.from('blocks').upsert({ blocker: reporterId, blocked: reportedId }, { onConflict: 'blocker,blocked', ignoreDuplicates: true });
  await admin.rpc('end_match', { p_match: m.id, p_actor: reporterId, p_reason: 'report' });
  return { id, severity: reasonSeverity(reason) };
}
