import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentMember } from '@/lib/auth/requireMember';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handle(req, false, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const { data: u } = await createAdminClient().from('users')
      .select('alias,intent,interests,first_name,about,status,suspended_until,warning_message,notif_prefs,verified_girl,gender,trusted_credits,queue_boost_minutes,referral_code,onboarded_at')
      .eq('id', member.userId).single();
    if (!u) return fail(404, 'not_found', 'Profile not found.');
    return ok({
      alias: u.alias, intent: u.intent, interests: u.interests, firstName: u.first_name, about: u.about,
      status: u.status, suspendedUntil: u.suspended_until, warning: u.warning_message, notifPrefs: u.notif_prefs,
      verified: u.verified_girl, referralCode: u.referral_code, onboarded: Boolean(u.onboarded_at),
      // gender itself is never sent to the browser; only what the UI needs
      canUseTrusted: u.gender === 'f' && (u.trusted_credits as number) > 0, trustedCredits: u.trusted_credits,
      queueBoostMinutes: u.queue_boost_minutes,
    });
  });
}

export async function POST(req: Request) {
  return handle(req, true, async () => {
    const member = await currentMember();
    if (!member) return fail(401, 'auth', 'Sign in first.');
    const parsed = z.object({ dismissWarning: z.literal(true) }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Nothing to do.');
    await createAdminClient().from('users').update({ warning_message: null }).eq('id', member.userId);
    return ok();
  });
}
