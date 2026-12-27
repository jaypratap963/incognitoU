const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SessionWindow { start: Date; end: Date; live: boolean }

/**
 * Default schedule: Tue/Thu/Sat 8-10 pm IST (IST has no DST).
 * Stage 2 replaces this with rows from the `sessions` table.
 */
export function currentOrNextSession(now: Date, days: number[] = [2, 4, 6], startHour = 20, durationHours = 2): SessionWindow {
  const nowIst = now.getTime() + IST_OFFSET_MS; // "wall clock" as UTC fields
  const istMidnight = Math.floor(nowIst / DAY_MS) * DAY_MS;
  for (let d = -1; d <= 8; d++) {
    const dayStart = istMidnight + d * DAY_MS;
    const weekday = new Date(dayStart).getUTCDay();
    if (!days.includes(weekday)) continue;
    const startIst = dayStart + startHour * 3_600_000;
    const endIst = startIst + durationHours * 3_600_000;
    if (endIst > nowIst) {
      return {
        start: new Date(startIst - IST_OFFSET_MS),
        end: new Date(endIst - IST_OFFSET_MS),
        live: nowIst >= startIst,
      };
    }
  }
  throw new Error('no session found');
}

export function formatIst(d: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', weekday: 'long', hour: 'numeric', minute: '2-digit', hour12: true,
  }).format(d);
}
