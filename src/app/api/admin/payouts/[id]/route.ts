import { z } from 'zod';
import { adminPost } from '@/lib/admin/route';
import { fail } from '@/lib/http/request';
import { ApiError } from '@/lib/session/service';
import { notifyPaid } from '@/lib/push/notify';

export const runtime = 'nodejs';

const Body = z.object({ action: z.literal('paid'), ref: z.string().trim().max(100).optional() });

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return fail(404, 'not_found', 'Card not found.');
  return adminPost(req, Body, async ({ db, adminId, body }) => {
    const { data, error } = await db.rpc('mark_paid', { p_card: id, p_admin: adminId, p_ref: body.ref ?? '' });
    if (error) throw new ApiError(409, 'not_claimed', 'This payout isn’t waiting to be paid.');
    await notifyPaid(db, data as string);
  });
}
