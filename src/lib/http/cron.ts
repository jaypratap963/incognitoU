import { timingSafeEqual } from 'node:crypto';
import { serverEnv } from '@/lib/config/env';

/** Bearer-secret check for scheduled endpoints (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`). */
export function cronAuthorised(req: Request): 'ok' | 'disabled' | 'denied' {
  const secret = serverEnv().CRON_SECRET;
  if (!secret) return 'disabled';
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b) ? 'ok' : 'denied';
}
