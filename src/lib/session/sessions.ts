import type { SupabaseClient } from '@supabase/supabase-js';
import { currentOrNextSession } from '@/lib/domain/nextSession';

export interface SessionRow {
  id: string;
  starts_at: string;
  ends_at: string;
  boy_quota_ratio: number;
}

/** Check-in opens this long before a session starts. */
export const CHECKIN_LEAD_MS = 3 * 3_600_000;

export const isLive = (s: SessionRow, now: Date) =>
  new Date(s.starts_at).getTime() <= now.getTime() && now.getTime() < new Date(s.ends_at).getTime();

/** The session people can currently check in to (earliest not-yet-ended one whose window has opened). */
export async function getCheckinSession(admin: SupabaseClient, now = new Date()): Promise<SessionRow | null> {
  const select = async () => {
    const { data, error } = await admin
      .from('sessions').select('*')
      .gt('ends_at', now.toISOString())
      .lte('starts_at', new Date(now.getTime() + CHECKIN_LEAD_MS).toISOString())
      .order('starts_at', { ascending: true }).limit(1);
    if (error) throw new Error(`sessions lookup failed: ${error.message}`);
    return (data?.[0] as SessionRow | undefined) ?? null;
  };

  const existing = await select();
  if (existing) return existing;

  // Materialise the scheduled window (Tue/Thu/Sat 8-10 pm IST) once it is inside the lead time.
  const w = currentOrNextSession(now);
  if (w.start.getTime() - now.getTime() > CHECKIN_LEAD_MS) return null;
  await admin.from('sessions').upsert(
    { starts_at: w.start.toISOString(), ends_at: w.end.toISOString() },
    { onConflict: 'starts_at', ignoreDuplicates: true },
  );
  return select();
}

/** Admin tool: open an extra session that starts right now. */
export async function openSessionNow(admin: SupabaseClient, minutes: number, now = new Date()): Promise<SessionRow> {
  const { data, error } = await admin.from('sessions')
    .insert({ starts_at: now.toISOString(), ends_at: new Date(now.getTime() + minutes * 60_000).toISOString() })
    .select('*').single();
  if (error) throw new Error(`could not open session: ${error.message}`);
  return data as SessionRow;
}
