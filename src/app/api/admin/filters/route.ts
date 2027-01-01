import { z } from 'zod';
import { adminPost, audit } from '@/lib/admin/route';
import { clearTermCache } from '@/lib/safety/service';
import { ApiError } from '@/lib/session/service';

export const runtime = 'nodejs';

const Body = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('add'), term: z.string().trim().toLowerCase().min(3).max(60),
    category: z.enum(['abuse', 'sexual', 'threat', 'reveal_pressure', 'slur']),
    mode: z.enum(['block', 'flag']), severity: z.enum(['normal', 'high']),
  }),
  z.object({ action: z.literal('remove'), id: z.string().uuid() }),
]);

export async function POST(req: Request) {
  return adminPost(req, Body, async ({ db, adminId, body }) => {
    if (body.action === 'add') {
      const { error } = await db.from('filter_terms').insert({ term: body.term, category: body.category, action: body.mode, severity: body.severity });
      if (error) throw new ApiError(409, 'exists', 'That term is already in the list.');
      await audit(db, adminId, 'filter.add', body.term);
    } else {
      await db.from('filter_terms').delete().eq('id', body.id);
      await audit(db, adminId, 'filter.remove', body.id);
    }
    clearTermCache();
  });
}
