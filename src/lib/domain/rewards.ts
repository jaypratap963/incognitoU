import { randomInt } from 'node:crypto';

export interface Prize { amount: number; weight: number }
export interface PerkOption { perk: 'queue_boost' | 'trusted_mode' | 'badge'; value: number; weight: number }
export type PerkTable = Record<'m' | 'f' | 'other', PerkOption[]>;

export function validatePrizeTable(t: unknown): string | null {
  if (!Array.isArray(t) || t.length === 0 || t.length > 12) return 'Add between 1 and 12 prizes.';
  for (const p of t as Prize[]) {
    if (!Number.isInteger(p.amount) || p.amount < 1 || p.amount > 1000) return 'Each amount must be a whole number from 1 to 1000.';
    if (!(typeof p.weight === 'number') || !(p.weight > 0)) return 'Each chance must be greater than 0.';
  }
  return null;
}

export const totalWeight = (t: { weight: number }[]) => t.reduce((s, p) => s + p.weight, 0);

/** Average cash cost of one card. */
export function expectedValue(t: Prize[]): number {
  const w = totalWeight(t);
  return t.reduce((s, p) => s + (p.amount * p.weight) / w, 0);
}

export function chances(t: Prize[]): { amount: number; percent: number }[] {
  const w = totalWeight(t);
  return t.map((p) => ({ amount: p.amount, percent: (p.weight / w) * 100 }));
}

const secureUnit = () => randomInt(0, 1_000_000_000) / 1_000_000_000;

export function drawWeighted<T extends { weight: number }>(items: T[], rnd: () => number = secureUnit): T {
  const w = totalWeight(items);
  let x = rnd() * w;
  for (const it of items) { x -= it.weight; if (x < 0) return it; }
  return items[items.length - 1]!;
}

export const drawPerk = (options: PerkOption[], rnd?: () => number): PerkOption => drawWeighted(options, rnd);

export const drawPrize = (t: Prize[], rnd?: () => number) => drawWeighted(t, rnd).amount;

/** Start of the current budget week (Monday 00:00 IST). Mirrors issue_card in the database. */
export function weekStartIst(now: Date): Date {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  const day = (ist.getUTCDay() + 6) % 7; // Monday = 0
  const midnight = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - day);
  return new Date(midnight - 5.5 * 3_600_000);
}
