import type { SupabaseClient } from '@supabase/supabase-js';
import { sealText } from '@/lib/crypto/vault';
import { drawPerk, drawPrize, type PerkOption, type PerkTable, type Prize } from '@/lib/domain/rewards';
import { ApiError } from '@/lib/session/service';
import { notifyCardReady } from '@/lib/push/notify';

export interface RewardConfig { weekly_budget: number; max_cash_cards_per_user: number; prize_table: Prize[]; perk_table: PerkTable }

export async function getConfig(admin: SupabaseClient): Promise<RewardConfig> {
  const { data, error } = await admin.from('reward_config').select('*').eq('id', 1).single();
  if (error || !data) throw new Error('reward config missing');
  return data as RewardConfig;
}

/** Turns newly qualified referrals into scratch cards. The server draws; the database enforces budget and caps. */
export async function issueCardsFor(admin: SupabaseClient, referrerId?: string): Promise<number> {
  const { data: ready } = await admin.rpc('qualify_referrals', { p_referrer: referrerId ?? null });
  const rows = (ready ?? []) as { referral_id: string; referrer_id: string }[];
  if (rows.length === 0) return 0;
  const cfg = await getConfig(admin);
  let issued = 0;
  for (const r of rows) {
    const { data: u } = await admin.from('users').select('gender').eq('id', r.referrer_id).maybeSingle();
    const options = cfg.perk_table[(u?.gender as 'm' | 'f' | 'other') ?? 'other'] as PerkOption[];
    const perk = drawPerk(options);
    const cash = drawPrize(cfg.prize_table);
    const { data: id } = await admin.rpc('issue_card', {
      p_user: r.referrer_id, p_referral: r.referral_id, p_cash: cash, p_perk: perk.perk, p_perk_value: perk.value,
    });
    if (id) { issued++; await notifyCardReady(admin, r.referrer_id); }
  }
  return issued;
}

export const UPI_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.-]{1,40}$/;

export async function claimCard(admin: SupabaseClient, userId: string, cardId: string, upi: string, upiConfirm: string): Promise<void> {
  const a = upi.trim(); const b = upiConfirm.trim();
  if (a.toLowerCase() !== b.toLowerCase()) throw new ApiError(400, 'mismatch', 'The two UPI IDs don’t match.');
  if (!UPI_RE.test(a)) throw new ApiError(400, 'bad_upi', 'That doesn’t look like a UPI ID (for example name@bank).');
  const { error } = await admin.rpc('claim_card', { p_card: cardId, p_user: userId, p_upi_enc: sealText('upi', cardId, a) });
  if (error) throw new ApiError(409, 'not_claimable', 'This card can’t be claimed.');
}

export async function rewardsView(admin: SupabaseClient, userId: string) {
  const [{ data: me }, { data: cards }, { data: refs }, cfg] = await Promise.all([
    admin.from('users').select('referral_code,queue_boost_minutes,trusted_credits,badges').eq('id', userId).single(),
    admin.from('reward_cards').select('id,kind,state,amount,perk,perk_value,created_at,claimed_at,paid_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(50),
    admin.from('referrals').select('qualified_at').eq('referrer_id', userId),
    getConfig(admin),
  ]);
  const amounts = cfg.prize_table.map((p) => p.amount);
  return {
    code: me?.referral_code as string,
    invited: refs?.length ?? 0,
    qualified: (refs ?? []).filter((r) => r.qualified_at).length,
    perks: { queueBoostMinutes: me?.queue_boost_minutes as number, trustedCredits: me?.trusted_credits as number, badges: (me?.badges as string[]) ?? [] },
    prizeRange: { min: Math.min(...amounts), max: Math.max(...amounts) },
    cards: (cards ?? []).map((c) => {
      const revealed = c.state !== 'unscratched'; // the prize stays hidden until scratched
      return {
        id: c.id as string, state: c.state as string, createdAt: c.created_at as string,
        kind: revealed ? (c.kind as string) : null, amount: revealed ? (c.amount as number) : null,
        perk: revealed ? (c.perk as string | null) : null, perkValue: revealed ? (c.perk_value as number | null) : null,
        claimedAt: c.claimed_at as string | null, paidAt: c.paid_at as string | null,
      };
    }),
  };
}
