import * as webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/config/env';

export type NotifKind = 'session' | 'match' | 'message' | 'keep' | 'rewards';
export interface PushPayload { title: string; body: string; url: string; tag?: string }

let ready: boolean | undefined;
function configure(): boolean {
  if (ready !== undefined) return ready;
  const env = serverEnv();
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const subject = env.VAPID_SUBJECT ?? env.APP_URL;
  if (!pub || !env.VAPID_PRIVATE_KEY || !subject) return (ready = false);
  webpush.setVapidDetails(subject, pub, env.VAPID_PRIVATE_KEY);
  return (ready = true);
}

/** Sends a generic notification to every device of the given users who haven't switched that kind off. Never throws. */
export async function notifyUsers(admin: SupabaseClient, userIds: string[], kind: NotifKind, payload: PushPayload): Promise<number> {
  try {
    if (userIds.length === 0 || !configure()) return 0;
    const { data: users } = await admin.from('users').select('id,notif_prefs,status').in('id', userIds);
    const allowed = (users ?? []).filter((u) => u.status !== 'banned' && (u.notif_prefs as Record<string, boolean>)?.[kind] !== false).map((u) => u.id as string);
    if (allowed.length === 0) return 0;
    const { data: subs } = await admin.from('push_subscriptions').select('id,endpoint,p256dh,auth').in('user_id', allowed);
    let sent = 0;
    await Promise.all((subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } }, JSON.stringify(payload), { TTL: 3600 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
      }
    }));
    return sent;
  } catch (e) {
    console.error('push failed', e instanceof Error ? e.message : 'unknown');
    return 0;
  }
}
