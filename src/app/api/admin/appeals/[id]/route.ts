import { z } from 'zod';
import { adminPost, audit } from '@/lib/admin/route';
import { fail } from '@/lib/http/request';
import { ApiError } from '@/lib/session/service';

export const runtime = 'nodejs';

const Body = z.object({ action: z.enum(['approve', 'deny']), note: z.string().trim().max(300).optional() });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(404, 'not_found', 'Appeal not found.');
  return adminPost(req, Body, async ({ db, adminId, body }) => {
    const { data: a } = await db.from('appeals').select('email_hash,status').eq('id', id).single();
    if (!a || a.status !== 'open') throw new ApiError(409, 'closed', 'This appeal is already resolved.');
    if (body.action === 'approve') {
      const { data: u } = await db.from('users').select('id').eq('email_hash', a.email_hash).maybeSingle();
      if (u) await db.rpc('unban_user', { p_user: u.id, p_actor: adminId });
      else await db.from('banned_hashes').delete().eq('email_hash', a.email_hash);
    }
    await db.from('appeals').update({
      status: body.action === 'approve' ? 'approved' : 'denied', resolved_by: adminId, resolved_at: new Date().toISOString(), resolution_note: body.note ?? null,
    }).eq('id', id);
    await audit(db, adminId, `appeal.${body.action}`, id);
  });
}
