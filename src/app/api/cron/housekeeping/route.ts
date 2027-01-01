import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { cronAuthorised } from '@/lib/http/cron';
import { issueCardsFor } from '@/lib/rewards/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Daily: purge expired messages (72 h), old snapshots and stale rows, then issue reward cards for newly qualified referrals. */
async function run(req: Request) {
  const auth = cronAuthorised(req);
  if (auth === 'disabled') return new NextResponse('Not found', { status: 404 });
  if (auth === 'denied') return new NextResponse('Unauthorized', { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('purge_expired');
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  const cards = await issueCardsFor(admin);
  return NextResponse.json({ ok: true, purge: data, cardsIssued: cards });
}
export const GET = run;
export const POST = run;
