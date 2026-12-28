import { NextResponse } from 'next/server';
import { ApiError } from '@/lib/session/service';
import { fail, sameOrigin } from './request';

/** Wraps a route body: same-origin check for writes, uniform error responses. */
export async function handle(req: Request, write: boolean, fn: () => Promise<Response>): Promise<Response> {
  if (write && !sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request blocked.');
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError) return fail(e.status, e.code, e.message);
    console.error('route error', e instanceof Error ? e.message : 'unknown');
    return NextResponse.json({ ok: false, error: 'server', message: 'Something went wrong. Try again.' }, { status: 500 });
  }
}
