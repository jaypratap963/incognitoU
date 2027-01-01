import type { SupabaseClient } from '@supabase/supabase-js';
import type { ZodType } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { currentAdmin } from '@/lib/auth/requireMember';
import { fail, ok } from '@/lib/http/request';
import { handle } from '@/lib/http/handler';

export async function audit(db: SupabaseClient, actor: string, action: string, target: string | null) {
  await db.from('audit_log').insert({ actor, action, target });
}

/** Shared wrapper for admin POST routes: same-origin, admin session, zod body, uniform errors. */
export function adminPost<T>(req: Request, schema: ZodType<T>, fn: (ctx: { db: SupabaseClient; adminId: string; body: T }) => Promise<Record<string, unknown> | void>) {
  return handle(req, true, async () => {
    const admin = await currentAdmin();
    if (!admin) return fail(403, 'forbidden', 'Admin sign-in required.');
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return fail(400, 'bad_request', 'Check the form and try again.');
    return ok((await fn({ db: createAdminClient(), adminId: admin.userId, body: parsed.data })) ?? {});
  });
}
