import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { cronAuthorised } from '@/lib/http/cron';
import { sendSessionReminders } from '@/lib/push/notify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Every minute (pg_cron + pg_net, or an external pinger): "session starts soon" and "session is live" pushes. */
async function run(req: Request) {
  const auth = cronAuthorised(req);
  if (auth === 'disabled') return new NextResponse('Not found', { status: 404 });
  if (auth === 'denied') return new NextResponse('Unauthorized', { status: 401 });
  return NextResponse.json({ ok: true, sent: await sendSessionReminders(createAdminClient()) });
}
export const GET = run;
export const POST = run;
