import { z } from 'zod';
import { adminPost, audit } from '@/lib/admin/route';
import { validatePrizeTable } from '@/lib/domain/rewards';
import { ApiError } from '@/lib/session/service';

export const runtime = 'nodejs';

const Body = z.object({
  weeklyBudget: z.number().int().min(0).max(100_000),
  maxCashCards: z.number().int().min(0).max(100),
  prizeTable: z.array(z.object({ amount: z.number(), weight: z.number() })),
});

export async function POST(req: Request) {
  return adminPost(req, Body, async ({ db, adminId, body }) => {
    const err = validatePrizeTable(body.prizeTable);
    if (err) throw new ApiError(400, 'bad_request', err);
    await db.from('reward_config').update({
      weekly_budget: body.weeklyBudget, max_cash_cards_per_user: body.maxCashCards, prize_table: body.prizeTable, updated_at: new Date().toISOString(),
    }).eq('id', 1);
    await audit(db, adminId, 'rewards.config', null);
  });
}
