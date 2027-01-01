import { NextResponse } from 'next/server';
import { hashIp } from '@/lib/crypto/emailHash';

export function clientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0]!.trim();
  return headers.get('x-real-ip') ?? 'unknown';
}

export function ipHash(headers: Headers, pepper: string): string {
  return hashIp(clientIp(headers), pepper);
}

/** Blocks cross-site POSTs. Prefers Sec-Fetch-Site (browsers send it on every request), falls back to Origin. */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin' || site === 'none';
  const origin = req.headers.get('origin');
  if (!origin) return true; // non-browser clients (curl, scripts)
  try {
    return new URL(origin).host === (req.headers.get('x-forwarded-host') ?? req.headers.get('host'));
  } catch {
    return false;
  }
}

export function fail(status: number, error: string, message: string) {
  return NextResponse.json({ ok: false, error, message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function ok(body: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: true, ...body }, { headers: { 'Cache-Control': 'no-store' } });
}
