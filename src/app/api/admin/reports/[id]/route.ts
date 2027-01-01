import { z } from 'zod';
import { adminPost, audit } from '@/lib/admin/route';
import { fail } from '@/lib/http/request';
import { ApiError } from '@/lib/session/service';

export const runtime = 'nodejs';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('dismiss'), note: z.string().trim().max(300).optional() }),
  z.object({ action: z.literal('strike'), strikeAction: z.enum(['warn', 'suspend3', 'suspend30', 'ban', 'auto']), note: z.string().trim().max(300).optional() }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(404, 'not_found', 'Report not found.');
  return adminPost(req, Body, async ({ db, adminId, body }) => {
    const { data: r } = await db.from('reports').select('id,reported,reason,severity,status').eq('id', id).single();
    if (!r || r.status !== 'open') throw new ApiError(409, 'closed', 'This report is already resolved.');

    if (body.action === 'strike') {
      const { error } = await db.rpc('apply_strike', {
        p_user: r.reported, p_action: body.strikeAction, p_reason: String(r.reason), p_severity: r.severity, p_actor: adminId, p_report: id,
      });
      if (error) throw new ApiError(400, 'bad_request', error.message);
    }
    await db.from('reports').update({
      status: body.action === 'dismiss' ? 'dismissed' : 'actioned', resolution: body.note ?? null, resolved_at: new Date().toISOString(), resolved_by: adminId,
    }).eq('id', id);
    await audit(db, adminId, `report.${body.action === 'dismiss' ? 'dismiss' : 'action'}`, id);
  });
}
