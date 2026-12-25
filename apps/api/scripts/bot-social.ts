/** What the fake people do outside Live, through the same API calls as the app. Staging and development only. */
import { randomUUID } from 'node:crypto';
import { API, seedPhone, type Tooling } from './tooling';

const REPLIES = ['Haha, tell me more 😄', 'Okay, that made me smile.', 'Filter coffee this weekend?', 'I was just thinking the same.', 'Your turn: beach or hills?'];
const LIKE_AFTER_MS = 6000;
const REPLY_AFTER_MS = 3000;
const LOOK_BACK_MS = 10 * 60_000;

const seedNumbers = new Map<string, number>();

/** The seeded person's own API client, or null when the id is not one of them. */
async function actAs(t: Tooling, userId: string) {
  if (!seedNumbers.size) {
    const hashes = new Map(Array.from({ length: 200 }, (_, n) => [t.phones.hash(seedPhone(n)), n]));
    for (const u of await t.prisma.user.findMany({ where: { phoneHash: { in: [...hashes.keys()] } }, select: { id: true, phoneHash: true } })) {
      seedNumbers.set(u.id, hashes.get(u.phoneHash!)!);
    }
  }
  const n = seedNumbers.get(userId);
  if (n === undefined) return null;
  const { accessToken } = await t.auth.sessionForSeedUser(seedPhone(n));
  return async (path: string, body: unknown) => {
    const res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`POST ${path} -> ${res.status}`);
  };
}

/** Two of three fake people like a real person back a few seconds later, so swiping can end in a match. */
export async function likeBack(t: Tooling, seeded: Set<string>) {
  const likes = await t.prisma.swipe.findMany({
    where: {
      action: 'like', undoneAt: null, actorId: { notIn: [...seeded] }, targetId: { in: [...seeded] },
      createdAt: { gte: new Date(Date.now() - LOOK_BACK_MS), lte: new Date(Date.now() - LIKE_AFTER_MS) },
    },
  });
  for (const { actorId, targetId } of likes) {
    if (parseInt(targetId.slice(-4), 16) % 3 === 0) continue;
    if (await t.prisma.swipe.findUnique({ where: { actorId_targetId: { actorId: targetId, targetId: actorId } } })) continue;
    await t.prisma.dailyUsage.deleteMany({ where: { userId: targetId } });
    await (await actAs(t, targetId))?.('/v1/discover/swipes', { targetId: actorId, action: 'like' });
  }
}

/** Answers when the last message in a match came from a real person. */
export async function replyInMatches(t: Tooling, seeded: Set<string>) {
  const recent = await t.prisma.message.findMany({
    where: { createdAt: { gte: new Date(Date.now() - LOOK_BACK_MS) }, match: { status: 'active' } },
    orderBy: { createdAt: 'desc' }, distinct: ['matchId'], include: { match: true },
  });
  for (const m of recent) {
    const other = m.match.userLo === m.senderId ? m.match.userHi : m.match.userLo;
    if (seeded.has(m.senderId) || !seeded.has(other) || Date.now() - m.createdAt.getTime() < REPLY_AFTER_MS) continue;
    const count = await t.prisma.message.count({ where: { matchId: m.matchId, senderId: other } });
    const post = await actAs(t, other);
    await post?.(`/v1/matches/${m.matchId}/read`, {});
    await post?.(`/v1/matches/${m.matchId}/messages`, { clientMsgId: randomUUID(), body: REPLIES[count % REPLIES.length] });
  }
}
