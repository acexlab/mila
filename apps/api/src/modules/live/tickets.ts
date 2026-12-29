import { affinity, NO_FILTERS, type MatchProfile, type PlanFilters } from '@mila/shared';

export interface Ticket {
  userId: string;
  mode: 'audio' | 'chat';
  regionId: number;
  gender: string;
  showGenders: string[];
  age: number;
  ageMin: number;
  ageMax: number;
  intent: string;
  cityId: number;
  /** Only what the person's plan includes. */
  filters: PlanFilters;
  verified: boolean;
  /** For filters only, never for a response. */
  religion: string | null;
  interests: number[];
  /** Sign-up answers, private ones included: for pairScore only, never for a response. */
  match: MatchProfile;
  joinedAt: number;
}

export const ticketKey = (userId: string) => `live:ticket:${userId}`;
export const queueKey = (mode: string, regionId: number) => `live:queue:${mode}:${regionId}`;
export const recentKey = (userId: string) => `live:recent:${userId}`;
export const timeoutKey = (userId: string) => `live:timeout:${userId}`;
export const TICKET_TTL_SECONDS = 30;
export const QUEUE_TIMEOUT_MS = 60_000;

export function toHash(t: Ticket): Record<string, string> {
  return {
    mode: t.mode, regionId: String(t.regionId), gender: t.gender, showGenders: t.showGenders.join(','), age: String(t.age),
    ageMin: String(t.ageMin), ageMax: String(t.ageMax), intent: t.intent, cityId: String(t.cityId),
    filters: JSON.stringify(t.filters), verified: t.verified ? '1' : '', religion: t.religion ?? '', interests: t.interests.join(','), match: JSON.stringify(t.match), joinedAt: String(t.joinedAt),
  };
}
const list = (s?: string) => (s ? s.split(',').filter(Boolean) : []);
export function fromHash(userId: string, h: Record<string, string>): Ticket | null {
  if (!h || !h.mode) return null;
  return {
    userId, mode: h.mode as Ticket['mode'], regionId: Number(h.regionId), gender: h.gender!, showGenders: list(h.showGenders),
    age: Number(h.age), ageMin: Number(h.ageMin), ageMax: Number(h.ageMax), intent: h.intent!, cityId: Number(h.cityId),
    filters: h.filters ? (JSON.parse(h.filters) as PlanFilters) : NO_FILTERS, verified: h.verified === '1', religion: h.religion || null, interests: list(h.interests).map(Number),
    match: h.match ? (JSON.parse(h.match) as MatchProfile) : { answers: {}, priorities: [] }, joinedAt: Number(h.joinedAt),
  };
}

/** Does `p` pass the filters `me` chose? The same rules as PASSES_SQL in Discover. */
function passes(me: Ticket, p: Ticket): boolean {
  const f = me.filters;
  return (!f.cityIds.length || f.cityIds.includes(p.cityId))
    && (!f.intents.length || (f.intents as string[]).includes(p.intent))
    && (!f.interestIds.length || f.interestIds.some((i) => p.interests.includes(i)))
    && (!f.verifiedOnly || p.verified)
    && (!f.religions.length || (!!p.religion && f.religions.includes(p.religion)))
    && f.sameAnswers.every((q) => !me.match.answers[q] || me.match.answers[q].some((o) => p.match.answers[q]?.includes(o)));
}

/** Hard filters, both directions. None of them relaxes while someone waits: they were all chosen on purpose. */
export function compatible(a: Ticket, b: Ticket): boolean {
  if (a.userId === b.userId) return false;
  if (!a.showGenders.includes(b.gender) || !b.showGenders.includes(a.gender)) return false;
  if (b.age < a.ageMin || b.age > a.ageMax || a.age < b.ageMin || a.age > b.ageMax) return false;
  return a.regionId === b.regionId && passes(a, b) && passes(b, a);
}

/** The answers weigh most (0 to 100); waiting still adds a point a second, so nobody is left behind. */
export function pairScore(a: Ticket, b: Ticket, now: number): number {
  const shared = a.interests.filter((i) => b.interests.includes(i)).length;
  return shared * 10 + (a.intent === b.intent ? 20 : 0) + 100 * affinity(a.match, b.match) + Math.floor((now - b.joinedAt) / 1000);
}

/** Atomically removes both users from the queue only if both are still waiting. */
export const CLAIM_LUA = `
if redis.call('ZSCORE', KEYS[1], ARGV[1]) and redis.call('ZSCORE', KEYS[1], ARGV[2]) then
  redis.call('ZREM', KEYS[1], ARGV[1], ARGV[2])
  return 1
end
return 0`;
