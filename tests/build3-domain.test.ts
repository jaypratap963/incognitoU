import { describe, expect, it } from 'vitest';
import { validatePassword } from '@/lib/domain/password';
import { checkMessage, hasContactInfo, type FilterTerm } from '@/lib/domain/filter';
import { chances, drawPrize, drawWeighted, expectedValue, validatePrizeTable, weekStartIst } from '@/lib/domain/rewards';
import { ladderAction, reasonSeverity } from '@/lib/domain/strikes';
import { planMatching, type PoolMember } from '@/lib/domain/matching';
import { boyPriority } from '@/lib/domain/quota';

describe('password rules', () => {
  it('accepts a reasonable password and rejects weak ones', () => {
    expect(validatePassword('river-lamp-42')).toBeNull();
    expect(validatePassword('short')).toMatch(/at least 8/);
    expect(validatePassword('aaaaaaaaaa')).toMatch(/repeated/);
    expect(validatePassword('Password123')).toMatch(/common/);
    expect(validatePassword('qwerty123')).toMatch(/common/);
    expect(validatePassword('x'.repeat(80) + 'y')).toMatch(/too long/);
    expect(validatePassword('ananya.singh2026', 'ananya.singh@example.edu')).toMatch(/email name/);
    expect(validatePassword('river-lamp-42', 'ab@example.edu')).toBeNull(); // short local part ignored
  });
});

const TERMS: FilterTerm[] = [
  { term: 'bitch', category: 'abuse', action: 'block', severity: 'normal' },
  { term: 'madarchod', category: 'abuse', action: 'block', severity: 'normal' },
  { term: 'send nudes', category: 'sexual', action: 'block', severity: 'normal' },
  { term: 'i will leak', category: 'threat', action: 'block', severity: 'high' },
  { term: 'which hostel', category: 'reveal_pressure', action: 'block', severity: 'normal' },
  { term: 'horny', category: 'sexual', action: 'flag', severity: 'normal' },
];

describe('message filter: contact details', () => {
  const blocked = [
    'call me 9876543210', 'my number is 98765 43210', '98765-43210 hai', '+91 98765 43210', '(987) 654-3210', '9 8 7 6 5 4 3 2 1 0',
    '9876.543.210', 'nine eight seven six five four three two one zero', 'ek do teen char paanch chhe saat aath nau',
    '९८७६५४३२१०', '9876 five 4321 0', 'add me on insta @cool_guy', 'ping @someone', 'mail me a.b@gmail.com', 'a.b (at) gmail dot com',
    'check https://example.com/x', 'go to www.site.in', 'visit bit.ly/abc', 'my insta is xyz', 'snap id is abc', 'whatsapp number?', 'find me on t.me/foo',
    'gmail dot com', 'yaar tg: foo',
  ];
  it.each(blocked)('blocks %s', (t) => expect(hasContactInfo(t)).toBe(true));

  const allowed = [
    'I am 20 years old', 'i scored 98.5 in 12th', 'meet at 7:30 near gate 3', 'room 204, 2nd floor', 'my roll is odd lol',
    'i watched 3 movies in 10 days', 'tickets cost 500 or 1000', 'one two three go', 'ek baar phir se bolo', 'do minute ruko',
    'e.g. this is fine', 'what time is it? 9:45', 'i like AI and ML', 'cgpa 8.9 out of 10', 'we were 2 of 4 friends, 1999 batch',
  ];
  it.each(allowed)('allows %s', (t) => expect(hasContactInfo(t)).toBe(false));
});

describe('message filter: word list', () => {
  it('blocks listed terms with their category and severity', () => {
    const r = checkMessage('you are a bitch', TERMS);
    expect(r).toMatchObject({ ok: false, kind: 'term', category: 'abuse' });
    expect(checkMessage('I will leak your photos', TERMS)).toMatchObject({ ok: false, category: 'threat', severity: 'high' });
    expect(checkMessage('which hostel do you stay in', TERMS)).toMatchObject({ ok: false, category: 'reveal_pressure' });
  });
  it('sees through spacing, repeats and letter swaps', () => {
    expect(checkMessage('b i t c h', TERMS).ok).toBe(false);
    expect(checkMessage('biiitch', TERMS).ok).toBe(false);
    expect(checkMessage('b1tch', TERMS).ok).toBe(false);
    expect(checkMessage('MADARCHOD', TERMS).ok).toBe(false);
    expect(checkMessage('m a d a r c h o d', TERMS).ok).toBe(false);
    expect(checkMessage('send   n.u.d.e.s', TERMS).ok).toBe(false);
  });
  it('does not flag innocent words that merely contain a term', () => {
    expect(checkMessage('hello, how was your day?', TERMS).ok).toBe(true);
    expect(checkMessage('the hostel food is bad', TERMS).ok).toBe(true);
    expect(checkMessage('assessment tomorrow, so stressed', TERMS).ok).toBe(true);
    expect(checkMessage('I love Scunthorpe and classic cars', TERMS).ok).toBe(true);
  });
  it('flag-only terms deliver the message but report a flag', () => {
    expect(checkMessage('so horny', TERMS)).toEqual({ ok: true, flag: { category: 'sexual', severity: 'normal' } });
  });
  it('contact details win over word matches and give a helpful message', () => {
    const r = checkMessage('9876543210', TERMS);
    expect(r).toMatchObject({ ok: false, kind: 'contact' });
    if (!r.ok) expect(r.message).toMatch(/Reveal/);
  });
});

describe('rewards', () => {
  const table = [{ amount: 5, weight: 52 }, { amount: 10, weight: 30 }, { amount: 20, weight: 12 }, { amount: 40, weight: 5.5 }, { amount: 100, weight: 0.5 }];
  it('validates tables', () => {
    expect(validatePrizeTable(table)).toBeNull();
    expect(validatePrizeTable([])).toBeTruthy();
    expect(validatePrizeTable([{ amount: 0, weight: 1 }])).toBeTruthy();
    expect(validatePrizeTable([{ amount: 5, weight: 0 }])).toBeTruthy();
    expect(validatePrizeTable([{ amount: 5.5, weight: 1 }])).toBeTruthy();
  });
  it('expected value and chances match the draft table', () => {
    expect(expectedValue(table)).toBeCloseTo(10.7, 1);
    expect(chances(table).reduce((s, c) => s + c.percent, 0)).toBeCloseTo(100);
    expect(chances(table).find((c) => c.amount === 100)!.percent).toBeCloseTo(0.5);
  });
  it('draws follow the weights (deterministic grid)', () => {
    const counts = new Map<number, number>();
    for (let i = 0; i < 10_000; i++) { const a = drawPrize(table, () => (i + 0.5) / 10_000); counts.set(a, (counts.get(a) ?? 0) + 1); }
    expect(counts.get(5)).toBe(5200); expect(counts.get(10)).toBe(3000); expect(counts.get(20)).toBe(1200);
    expect(counts.get(40)).toBe(550); expect(counts.get(100)).toBe(50);
  });
  it('the real random source only produces listed amounts and every prize is reachable', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 20_000; i++) seen.add(drawPrize(table));
    expect([...seen].every((a) => [5, 10, 20, 40, 100].includes(a))).toBe(true);
    expect(seen.has(5) && seen.has(40)).toBe(true);
    expect(drawWeighted([{ weight: 1, v: 'x' }]).v).toBe('x');
  });
  it('budget week starts Monday 00:00 IST', () => {
    expect(weekStartIst(new Date('2026-12-30T10:00:00Z')).toISOString()).toBe('2026-12-27T18:30:00.000Z'); // Mon 28 Dec 00:00 IST
    expect(weekStartIst(new Date('2026-12-27T18:29:00Z')).toISOString()).toBe('2026-12-20T18:30:00.000Z'); // still Sunday in IST
  });
});

describe('strikes', () => {
  it('ladder: warn, 3 days, 30 days, ban', () => {
    expect([0, 1, 2, 3, 9].map(ladderAction)).toEqual(['warn', 'suspend3', 'suspend30', 'ban', 'ban']);
  });
  it('threat-type reports are high severity', () => {
    expect(reasonSeverity('threats')).toBe('high');
    expect(reasonSeverity('stalking')).toBe('high');
    expect(reasonSeverity('harassment')).toBe('normal');
  });
});

describe('trusted-only matching and queue boost', () => {
  const m = (id: string, gender: PoolMember['gender'], extra: Partial<PoolMember> = {}): PoolMember => ({
    userId: id, gender, interests: [], intent: 'open', idleRounds: 0, skippedStreak: 0, priority: 0, ...extra,
  });
  it('a trusted-only girl is paired only with reputation >= 60', () => {
    const none = new Set<string>();
    const low = planMatching({ pool: [m('g', 'f', { trustedOnly: true }), m('b', 'm', { reputation: 50 })], blocked: none, history: none });
    expect(low.pairs).toEqual([]);
    const ok = planMatching({ pool: [m('g', 'f', { trustedOnly: true }), m('b1', 'm', { reputation: 50 }), m('b2', 'm', { reputation: 70 })], blocked: none, history: none });
    expect(ok.pairs).toEqual([['b2', 'g']]);
    const open = planMatching({ pool: [m('g', 'f'), m('b', 'm', { reputation: 10 })], blocked: none, history: none });
    expect(open.pairs).toHaveLength(1);
  });
  it('queue boost adds minutes of priority', () => {
    const base = { checkedInAt: Date.now(), reputation: 50, recentSessions: 0 };
    expect(boyPriority({ ...base, boostMinutes: 20 }, Date.now())).toBeCloseTo(boyPriority(base, Date.now()) + 20);
  });
});
