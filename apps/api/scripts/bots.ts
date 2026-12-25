/**
 * Fake people for the Live queue, so one real phone has someone to be paired with.
 *   pnpm --filter @mila/api bots -- --mode audio --count 20
 * Uses the users from seed:dev (even numbers are women, odd are men). Refuses to run in production.
 */
import { parseArgs } from 'node:util';
import { LiveBot } from './live-bot';
import { API, openTooling, seedPhone } from './tooling';

const LINES = ['Hi! How is your day going?', 'Tea or coffee?', 'I went to Fort Kochi last weekend, the light was lovely.', 'What music are you into?', 'Ha, same here.'];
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
      for (const line of LINES) {
        await sleep(4000);
        if ((await bot.session(s.sessionId)).state !== 'active') break;
        await bot.say(s.sessionId, line);
      }
    }
    const end = await bot.waitForState(s.sessionId, ['ended', 'decided', 'failed'], 330_000);
    if (end.state === 'ended' && end.decisionDeadline) await bot.decide(s.sessionId, 'continue');
    console.warn(`${bot.name}: finished (${end.state}, ${end.endReason ?? 'matched'})`);
  } finally {
    await bot.disconnect();
  }
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== '--'),
    options: { mode: { type: 'string', default: 'audio' }, count: { type: 'string', default: '10' }, once: { type: 'boolean', default: false } },
  });
  const mode = values.mode === 'chat' ? 'chat' : 'audio';
  const count = Math.min(200, Math.max(1, Number(values.count) || 10));
  const t = await openTooling();
  let stop = false;
  process.on('SIGINT', () => (stop = true));
  process.on('SIGTERM', () => (stop = true));

  await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      await sleep(i * 150);
      let failures = 0;
      while (!stop) {
        try {
          // A fresh session each round: access tokens last 15 minutes.
          const { accessToken } = await t.auth.sessionForSeedUser(seedPhone(i));
          await round(new LiveBot(API, accessToken, `bot ${i}`, 300 + (i % 12) * 40), mode);
          failures = 0;
        } catch (e) {
          failures++;
          console.warn(`bot ${i}: ${(e as Error).message}`);
          // Daily limits and rate limits apply to bots too; back off instead of hammering.
          await sleep(Math.min(300_000, 10_000 * failures));
        }
        if (values.once) break;
        await sleep(2000);
      }
    }),
  );
  await t.app.close();
  process.exit(0);
}
void main();
