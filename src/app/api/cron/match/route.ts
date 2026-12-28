import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { serverEnv } from '@/lib/config/env';
import { CHECKIN_LEAD_MS, type SessionRow } from '@/lib/session/sessions';
import { runRound } from '@/lib/session/service';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorised(req: Request): boolean {
  const secret = serverEnv().CRON_SECRET;
  if (!secret) return false;
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Optional external trigger (pg_cron, cron-job.org). Rounds also run lazily without it. */
async function run(req: Request) {
  if (!serverEnv().CRON_SECRET) return new NextResponse('Not found', { status: 404 });
  if (!authorised(req)) return new NextResponse('Unauthorized', { status: 401 });
  const admin = createAdminClient();
  const now = new Date();
  const { data } = await admin.from('sessions').select('*')
    .gt('ends_at', now.toISOString()).lte('starts_at', new Date(now.getTime() + CHECKIN_LEAD_MS).toISOString());
  const results = [];
  for (const s of (data ?? []) as SessionRow[]) {
    const { data: ok } = await admin.rpc('try_acquire_round', { p_session: s.id, p_min_seconds: 20 });
    if (ok === true) results.push({ session: s.id, ...(await runRound(admin, s, now)) });
  }
  return NextResponse.json({ ok: true, results });
}
export const GET = run;
export const POST = run;
