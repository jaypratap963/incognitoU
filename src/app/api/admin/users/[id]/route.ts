import { z } from 'zod';
import { adminPost, audit } from '@/lib/admin/route';
import { fail } from '@/lib/http/request';
import { ApiError } from '@/lib/session/service';

export const runtime = 'nodejs';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['verify_girl', 'unverify_girl', 'restore']) }),
  z.object({ action: z.literal('strike'), strikeAction: z.enum(['warn', 'suspend3', 'suspend30', 'ban', 'auto']), reason: z.string().trim().min(3).max(200), severity: z.enum(['normal', 'high']).default('normal') }),
  z.object({ action: z.enum(['badge_add', 'badge_remove']), badge: z.string().trim().min(2).max(24) }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(404, 'not_found', 'User not found.');
  return adminPost(req, Body, async ({ db, adminId, body }) => {
    if (body.action === 'verify_girl' || body.action === 'unverify_girl') {
      await db.from('users').update({ verified_girl: body.action === 'verify_girl' }).eq('id', id);
      await audit(db, adminId, `user.${body.action}`, id);
    } else if (body.action === 'restore') {
      await db.rpc('unban_user', { p_user: id, p_actor: adminId });
    } else if (body.action === 'strike') {
      const { data, error } = await db.rpc('apply_strike', { p_user: id, p_action: body.strikeAction, p_reason: body.reason, p_severity: body.severity, p_actor: adminId, p_report: null });
      if (error) throw new ApiError(400, 'bad_request', error.message);
      return { result: data };
    } else if (body.action === 'badge_add' || body.action === 'badge_remove') {
      const { data: u } = await db.from('users').select('badges').eq('id', id).single();
      const set = new Set((u?.badges as string[]) ?? []);
      if (body.action === 'badge_add') set.add(body.badge); else set.delete(body.badge);
      await db.from('users').update({ badges: [...set] }).eq('id', id);
      await audit(db, adminId, `user.${body.action}`, id);
    }
  });
}
