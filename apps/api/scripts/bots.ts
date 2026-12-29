/**
 * Fake people for the Live queue, so one real phone has someone to be paired with.
 * They wait until a real person joins; with --pair-up they all join once and meet each other.
 *   pnpm --filter @mila/api bots -- --mode audio --count 20
 * --mode both serves audio matches and random chats, and also likes people back and answers their messages.
 * --offset picks other users, so an audio group and a chat group can run side by side.
 * Uses the users from seed:dev (even numbers are women, odd are men). Refuses to run in production.
 */
import { ageFromBirthDate, NO_FILTERS } from '@mila/shared';
import { parseArgs } from 'node:util';
import { pair } from '../src/common/ids';
import { compatible, fromHash, pairScore, queueKey, recentKey, ticketKey, type Ticket } from '../src/modules/live/tickets';
import { likeBack, replyInMatches } from './bot-social';
import { LiveBot } from './live-bot';
import { API, openTooling, seedPhone, type Tooling } from './tooling';

const LINES = ['Hi! How is your day going?', 'Tea or coffee?', 'I went to Fort Kochi last weekend, the light was lovely.', 'What music are you into?', 'Ha, same here.'];
const PATIENCE_MS = 12_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function round(bot: LiveBot, mode: 'audio' | 'chat') {
  await bot.join(mode);
  const s = await bot.waitForSession();
  if (!s) return;
  console.warn(`${bot.name}: paired (${mode})`);
  try {
    if (mode === 'audio') {
      // Room creation is a moment behind pairing.
      const ready = await bot.waitForState(s.sessionId, ['connecting', 'active', 'failed', 'ended'], 10_000);
      if (ready.state === 'connecting' || ready.state === 'active') await bot.connectAudio(s.sessionId);
    } else {
      for (const [i, line] of LINES.entries()) {
        await sleep(4000);
        if ((await bot.session(s.sessionId)).state !== 'active') break;
        await bot.say(s.sessionId, line);
        if (i === 1) await bot.like(s.sessionId); // so the tester's Like ends in a match
      }
    }
    const end = await bot.waitForState(s.sessionId, ['ended', 'decided', 'failed'], 330_000);
    if (end.state === 'ended' && end.decisionDeadline) await bot.decide(s.sessionId, 'continue');
    console.warn(`${bot.name}: finished (${end.state}, ${end.endReason ?? 'matched'})`);
  } finally {
    await bot.disconnect();
  }
}

interface Bot {
  n: number;
  id: string;
  busy: boolean;
  failures: number;
  /** What the matcher will know about this bot, to send only someone who fits. */
  ticket: Ticket;
}

async function loadBots(t: Tooling, offset: number, count: number): Promise<Bot[]> {
  const bots: Bot[] = [];
  for (let n = offset; n < offset + count; n++) {
    const u = await t.prisma.user.findUnique({
      where: { phoneHash: t.phones.hash(seedPhone(n)) },
      include: { profile: { include: { city: true } }, preferences: true, interests: true, matchAnswers: true, religion: true, photos: { where: { state: 'approved' } } },
    });
    const p = u?.profile;
    if (!u || !p?.birthDate || !p.gender || !p.intent || !p.city || !u.preferences) continue;
    bots.push({
      n, id: u.id, busy: false, failures: 0,
      ticket: {
        userId: u.id, mode: 'audio', regionId: p.city.launchRegionId, gender: p.gender, showGenders: u.preferences.showGenders,
        age: ageFromBirthDate(p.birthDate.toISOString().slice(0, 10)), ageMin: u.preferences.ageMin, ageMax: u.preferences.ageMax,
        intent: p.intent, cityId: p.city.id, filters: NO_FILTERS, verified: u.photos.length > 0 && u.photos.every((x) => x.verifiedAt), religion: u.religion?.religion ?? null,
        interests: u.interests.map((i) => i.interestId), joinedAt: 0,
        match: {
          answers: Object.fromEntries(u.matchAnswers.map((a) => [a.questionId, a.optionIds])),
          priorities: u.matchAnswers.filter((a) => a.priority).map((a) => a.questionId),
        },
      },
    });
  }
  return bots;
}

/** Runs one session for a bot. Bots are exempt from the daily limit, so testers never run out of partners. */
async function serve(t: Tooling, bot: Bot, mode: 'audio' | 'chat') {
  bot.busy = true;
  try {
    await t.prisma.dailyUsage.deleteMany({ where: { userId: bot.id } });
    await t.redis.client.del(`rl:live-join:${bot.id}`);
    const { accessToken } = await t.auth.sessionForSeedUser(seedPhone(bot.n)); // fresh: tokens last 15 minutes
    await round(new LiveBot(API, accessToken, `bot ${bot.n}`, 300 + (bot.n % 12) * 40, 'echo'), mode);
    bot.failures = 0;
  } catch (e) {
    console.warn(`bot ${bot.n}: ${(e as Error).message}`);
    await sleep(Math.min(60_000, 5000 * ++bot.failures));
  } finally {
    bot.busy = false;
  }
}

/** Real people waiting in the queue, longest wait first. */
async function waitingPeople(t: Tooling, mode: 'audio' | 'chat', botIds: Set<string>): Promise<Ticket[]> {
  const out: Ticket[] = [];
  for (const key of await t.redis.client.keys(queueKey(mode, 0).replace(/0$/, '*'))) {
    for (const id of await t.redis.client.zrange(key, 0, 49)) {
      const ticket = botIds.has(id) ? null : fromHash(id, await t.redis.client.hgetall(ticketKey(id)));
      if (ticket) out.push(ticket);
    }
  }
  return out;
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: {
      mode: { type: 'string', default: 'audio' }, count: { type: 'string', default: '10' }, offset: { type: 'string', default: '0' },
      'pair-up': { type: 'boolean', default: false },
    },
  });
  const modes: ('audio' | 'chat')[] = values.mode === 'both' ? ['audio', 'chat'] : [values.mode === 'chat' ? 'chat' : 'audio'];
  const count = Math.min(200, Math.max(1, Number(values.count) || 10));
  const t = await openTooling();
  const bots = await loadBots(t, Math.max(0, Number(values.offset) || 0), count);
  if (!bots.length) throw new Error('No seeded users found. Run seed:dev first.');
  // Only the seeded range counts as bots, so another bot group is never treated as people.
  const seeded = new Set((await t.prisma.user.findMany({ where: { phoneHash: { in: Array.from({ length: 200 }, (_, i) => t.phones.hash(seedPhone(i))) } }, select: { id: true } })).map((u) => u.id));

  if (values['pair-up']) {
    await Promise.all(bots.map((b) => serve(t, b, modes[0]!)));
    await t.app.close();
    process.exit(0);
  }

  let stop = false;
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => (stop = true));
  console.warn(`${bots.length} bots ready for ${modes.join(' and ')}`);
  const sentAt = new Map<string, number>();
  for (let turn = 0; !stop; turn++) {
    try {
      if (values.mode === 'both' && turn % 4 === 0) {
        await likeBack(t, seeded);
        await replyInMatches(t, seeded);
      }
      const waiting = await Promise.all(modes.map(async (mode) => (await waitingPeople(t, mode, seeded)).map((person) => ({ mode, person }))));
      for (const { mode, person } of waiting.flat()) {
        // Let two real phones find each other first.
        if (Date.now() - person.joinedAt < PATIENCE_MS) continue;
        if (Date.now() - (sentAt.get(person.userId) ?? 0) < 8000) continue; // one is already on the way
        const met = new Set(await t.redis.client.smembers(recentKey(person.userId)));
        const at = Date.now();
        const fits = bots
          .filter((b) => !b.busy && b.ticket.regionId === person.regionId && compatible(person, b.ticket))
          .sort((a, b) => pairScore(person, { ...b.ticket, joinedAt: at }, at) - pairScore(person, { ...a.ticket, joinedAt: at }, at));
        // The matcher never pairs people who are matched, so take someone new while there is one.
        const matched = new Set((await t.prisma.match.findMany({
          where: { status: 'active', OR: [{ userLo: person.userId }, { userHi: person.userId }] }, select: { userLo: true, userHi: true },
        })).map((m) => (m.userLo === person.userId ? m.userHi : m.userLo)));
        const fresh = fits.filter((b) => !matched.has(b.id));
        const bot = fresh.find((b) => !met.has(b.id)) ?? fresh[0] ?? fits[0];
        if (!bot) continue;
        // Matched with every bot that fits: end one of those matches, so a tester can always make another call.
        if (matched.has(bot.id)) {
          const [userLo, userHi] = pair(person.userId, bot.id);
          await t.prisma.match.updateMany({ where: { userLo, userHi, status: 'active' }, data: { status: 'unmatched', endedAt: new Date() } });
        }
        // Few bots, many test calls: forget the 24 h "just met" rule between this bot and this tester.
        await t.redis.client.multi().srem(recentKey(person.userId), bot.id).srem(recentKey(bot.id), person.userId).exec();
        sentAt.set(person.userId, Date.now());
        void serve(t, bot, mode);
      }
    } catch (e) {
      console.warn(`bots: ${(e as Error).message}`);
    }
    await sleep(1000);
  }
  await t.app.close();
  process.exit(0);
}
void main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});
