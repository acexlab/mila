import { affinity, type MatchProfile } from '@mila/shared';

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
  intents: string[];
  cityId: number;
  cityIds: number[];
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
export const RELAX_CITY_AFTER_MS = 20_000;

export function toHash(t: Ticket): Record<string, string> {
  return {
    mode: t.mode, regionId: String(t.regionId), gender: t.gender, showGenders: t.showGenders.join(','), age: String(t.age),
    ageMin: String(t.ageMin), ageMax: String(t.ageMax), intent: t.intent, intents: t.intents.join(','), cityId: String(t.cityId),
    cityIds: t.cityIds.join(','), interests: t.interests.join(','), match: JSON.stringify(t.match), joinedAt: String(t.joinedAt),
  };
}
const list = (s?: string) => (s ? s.split(',').filter(Boolean) : []);
export function fromHash(userId: string, h: Record<string, string>): Ticket | null {
  if (!h || !h.mode) return null;
  return {
    userId, mode: h.mode as Ticket['mode'], regionId: Number(h.regionId), gender: h.gender!, showGenders: list(h.showGenders),
    age: Number(h.age), ageMin: Number(h.ageMin), ageMax: Number(h.ageMax), intent: h.intent!, intents: list(h.intents),
    cityId: Number(h.cityId), cityIds: list(h.cityIds).map(Number), interests: list(h.interests).map(Number),
    match: h.match ? (JSON.parse(h.match) as MatchProfile) : { answers: {}, priorities: [] }, joinedAt: Number(h.joinedAt),
  };
}

/** Hard filters, both directions. City relaxes to the whole region after 20 s; gender, age and blocks never relax. */
export function compatible(a: Ticket, b: Ticket, now: number): boolean {
  if (a.userId === b.userId) return false;
  if (!a.showGenders.includes(b.gender) || !b.showGenders.includes(a.gender)) return false;
  if (b.age < a.ageMin || b.age > a.ageMax || a.age < b.ageMin || a.age > b.ageMax) return false;
  if (a.intents.length && !a.intents.includes(b.intent)) return false;
  if (b.intents.length && !b.intents.includes(a.intent)) return false;
  const relaxed = now - a.joinedAt > RELAX_CITY_AFTER_MS || now - b.joinedAt > RELAX_CITY_AFTER_MS;
  if (!relaxed) {
    if (a.cityIds.length && !a.cityIds.includes(b.cityId)) return false;
    if (b.cityIds.length && !b.cityIds.includes(a.cityId)) return false;
  }
  return a.regionId === b.regionId;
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
