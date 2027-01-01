export interface FilterTerm {
  term: string;
  category: 'abuse' | 'sexual' | 'threat' | 'reveal_pressure' | 'slur';
  action: 'block' | 'flag';
  severity: 'normal' | 'high';
}

export type FilterResult =
  | { ok: true; flag?: { category: string; severity: 'normal' | 'high' } }
  | { ok: false; kind: 'contact' | 'term'; category: string; severity: 'normal' | 'high'; message: string };

const MESSAGES: Record<string, string> = {
  contact: 'Phone numbers, links and handles aren’t allowed here. Keep it in the chat until you both tap Reveal.',
  abuse: 'That message breaks our respect rules, so it wasn’t sent.',
  slur: 'That message breaks our respect rules, so it wasn’t sent.',
  sexual: 'Keep it respectful. Sexual content isn’t allowed, so that wasn’t sent.',
  threat: 'Threats aren’t allowed. That wasn’t sent and the chat has been flagged for review.',
  reveal_pressure: 'Revealing is up to both of you. Please don’t ask for personal details.',
};

const DEVANAGARI = '०१२३४५६७८९';
const toAscii = (s: string) => s.normalize('NFKC').replace(/[०-९]/g, (d) => String(DEVANAGARI.indexOf(d)));

const DIGIT_WORDS = new Set(['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'shunya', 'ek', 'do', 'teen',
  'char', 'chaar', 'paanch', 'panch', 'chhe', 'chhah', 'saat', 'sat', 'aath', 'nau', 'nao']);

const URL_RE = /\b(?:https?:\/\/|www\.)\S+/;
const DOMAIN_RE = /\b[a-z0-9-]{2,}\.(?:com|in|org|net|co|io|me|ly|app|xyz|link|gl|be|ee|info|biz|dev|ai|edu|tk|ac\.in)\b/;
const SPELLED_DOMAIN_RE = /\b[a-z0-9-]{2,}\s*(?:\(dot\)|\[dot\]|\bdot\b)\s*(?:com|in|org|net|co|me)\b/;
const SHORT_RE = /\b(?:t\.me|wa\.me|bit\.ly|tinyurl\.com)\b/;
const EMAIL_RE = /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9-]+\s*(?:\.|\(dot\)|\bdot\b)\s*[a-z]{2,}/;
const HANDLE_RE = /(?:^|[^a-z0-9_])@[a-z0-9_.]{3,}/;
const PLATFORMS = 'insta|instagram|snap|snapchat|whatsapp|whats app|telegram|discord|facebook';
const SOCIAL_ID_RE = new RegExp(`\\b(?:${PLATFORMS}|wa|tg|ig|fb)\\b\\s*(?:id|handle|username|user name|number|no|nbr|dm|ib|inbox|add|:|=)`);
const MY_SOCIAL_RE = new RegExp(`\\b(?:my|ur|your|apna|mera)\\s+(?:${PLATFORMS})\\b`);
const PHONE_RE = /(?:\+?\s*91[\s.\-]*)?(?:\d[\s.\-()]*){10,}/g;

function hasPhone(norm: string): boolean {
  for (const m of norm.matchAll(PHONE_RE)) if (m[0].replace(/\D/g, '').length >= 10) return true;
  // digits spelled out or split into groups ("nine eight seven ...", "9876 five 4321 0")
  let units = 0; let words = 0;
  for (const t of norm.split(/[^a-z0-9]+/).filter(Boolean)) {
    if (/^\d+$/.test(t)) { units += t.length; }
    else if (DIGIT_WORDS.has(t)) { units += 1; words += 1; }
    else { units = 0; words = 0; continue; }
    if (units >= 10 || words >= 8) return true;
  }
  return false;
}

export function hasContactInfo(text: string): boolean {
  const norm = toAscii(text).toLowerCase();
  return URL_RE.test(norm) || DOMAIN_RE.test(norm) || SPELLED_DOMAIN_RE.test(norm) || SHORT_RE.test(norm) || EMAIL_RE.test(norm)
    || HANDLE_RE.test(norm) || SOCIAL_ID_RE.test(norm) || MY_SOCIAL_RE.test(norm) || hasPhone(norm);
}

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

/** spaced: words separated by single spaces; collapsed: letters only; both with repeats squeezed ("fuuuck" -> "fuck"). */
export function normalizeForMatch(text: string): { spaced: string; collapsed: string } {
  const lower = text.normalize('NFKC').toLowerCase().replace(/[0134578@$!]/g, (c) => LEET[c] ?? c);
  const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');
  // join letter-by-letter spelling ("b i t c h") before squeezing repeats
  const merged: string[] = []; let run: string[] = [];
  const flush = () => { if (run.length >= 3) merged.push(run.join('')); else merged.push(...run); run = []; };
  for (const tok of lower.replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean)) {
    if (tok.length === 1) run.push(tok); else { flush(); merged.push(tok); }
  }
  flush();
  const spaced = merged.map(squeeze).join(' ');
  return { spaced, collapsed: spaced.replace(/ /g, '') };
}

function termMatches(text: { spaced: string; collapsed: string }, rawTerm: string): boolean {
  const t = normalizeForMatch(rawTerm);
  if (!t.spaced) return false;
  if (` ${text.spaced} `.includes(` ${t.spaced} `)) return true;
  // catches "m a d a r c h o d" style spacing, only for longer terms to avoid false positives
  return t.collapsed.length >= 6 && text.collapsed.includes(t.collapsed);
}

/** Decides whether a chat message may be delivered. Pure; the term list comes from the database. */
export function checkMessage(text: string, terms: FilterTerm[]): FilterResult {
  if (hasContactInfo(text)) return { ok: false, kind: 'contact', category: 'contact', severity: 'normal', message: MESSAGES.contact! };

  const norm = normalizeForMatch(text);
  const ordered = [...terms].sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high'));
  let flag: { category: string; severity: 'normal' | 'high' } | undefined;
  for (const t of ordered) {
    if (!termMatches(norm, t.term)) continue;
    if (t.action === 'block') {
      return { ok: false, kind: 'term', category: t.category, severity: t.severity, message: MESSAGES[t.category] ?? MESSAGES.abuse! };
    }
    flag ??= { category: t.category, severity: t.severity };
  }
  return flag ? { ok: true, flag } : { ok: true };
}
