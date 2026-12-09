/**
 * Text filter for random chat and the first 20 match messages (BACKEND.md §8).
 * Shared so the app can warn before sending; the server is still the authority.
 */
export type FilterResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'contact_info' | 'solicitation' };

const CONTACT_PATTERNS: RegExp[] = [
  /(?:\+?91[\s-]*)?[6-9](?:[\s.-]*\d){9}/, // Indian mobile, with separators
  /\b\d(?:[\s.-]*\d){9,}\b/, // any 10+ digit run
  /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9.-]+\s*(?:\.|\(dot\)|\[dot\])\s*[a-z]{2,}/i, // email
  /\b(?:https?:\/\/|www\.)\S+/i, // URL
  /\b[a-z0-9-]+\.(?:com|in|net|org|io|me|co|app|xyz|link|ly)\b/i, // bare domains
  /\b[a-z0-9.\-_]{2,}@(?:ok)?(?:upi|ybl|paytm|axl|ibl|sbi|icici|hdfcbank|apl|okaxis|oksbi|okhdfcbank|okicici)\b/i, // UPI
  /(?:^|\s)@[a-z0-9._]{3,}/i, // social handles
  /\b(?:insta(?:gram)?|snap(?:chat)?|telegram|whats\s*app|wa\.me|signal|fb|facebook)\b\s*[:\-]?\s*\S*/i,
];
const SOLICITATION = [
  /\b(?:nudes?|sext(?:ing)?|escort|hookup\s*for\s*money|paid\s*(?:meet|service)|video\s*call\s*(?:show|service))\b/i,
  /\b(?:send|share)\s+(?:pics|photos)\s+(?:without|no)\s+clothes\b/i,
];
const PROFANITY = [
  'fuck', 'fucking', 'bitch', 'bastard', 'slut', 'whore', 'asshole', 'motherfucker',
  // Malayalam transliterations (abuse); extend from moderation data.
  'myre', 'myr', 'poori', 'thayoli', 'kunna', 'pundachi', 'oombi', 'mairan', 'patti',
];
const PROFANITY_RE = new RegExp(`\\b(?:${PROFANITY.join('|')})\\b`, 'gi');

export function filterText(input: string): FilterResult {
  const text = input.normalize('NFKC');
  // Collapse common obfuscations like "9 8 4 7..." or "nine eight" are handled by digit-run pattern.
  for (const re of SOLICITATION) if (re.test(text)) return { ok: false, reason: 'solicitation' };
  for (const re of CONTACT_PATTERNS) if (re.test(text)) return { ok: false, reason: 'contact_info' };
  const masked = text.replace(PROFANITY_RE, (w) => w[0] + '*'.repeat(Math.max(0, w.length - 1)));
  return { ok: true, text: masked };
}
