/**
 * End-to-end audio match against a running API and a real LiveKit server (README, "Check real audio").
 *   pnpm --filter @mila/api e2e:audio
 * Two fake phones join the queue, get paired, hear each other's tone, talk until the server ends the
 * call, both say yes, and exactly one match exists. Exits 1 on the first failed check.
 */
import { LiveBot } from './live-bot';
import { API, openTooling, seedPhone } from './tooling';

function check(ok: boolean, what: string) {
  console.warn(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
  if (!ok) process.exit(1);
}
const near = (hz: number, want: number) => Math.abs(hz - want) < want * 0.1;

async function main() {
  const t = await openTooling();
  const phones = [seedPhone(0), seedPhone(1)]; // a woman and a man from the seed
  const pairs = await Promise.all(phones.map((p) => t.auth.sessionForSeedUser(p)));
  const [a, b] = [new LiveBot(API, pairs[0]!.accessToken, 'A', 440), new LiveBot(API, pairs[1]!.accessToken, 'B', 700)] as const;
  const ids = (await Promise.all([a, b].map((x) => x.call<{ userId: string }>('GET', '/v1/me')))).map((m) => m.userId);
  // Repeatable: forget today's quota, the 24 h "recently paired" rule and old matches of these two fake users.
  await t.prisma.dailyUsage.deleteMany({ where: { userId: { in: ids } } });
  await t.prisma.match.deleteMany({ where: { userLo: { in: ids }, userHi: { in: ids } } });
  await t.redis.client.del(...ids.map((i) => `live:recent:${i}`), ...ids.map((i) => `rl:live-join:${i}`));

  await Promise.all([a.join('audio'), b.join('audio')]);
  const [sa, sb] = await Promise.all([a.waitForSession(), b.waitForSession()]);
  check(!!sa && !!sb && sa.sessionId === sb.sessionId, 'both phones are paired into the same session');
  const id = sa!.sessionId;
  await a.waitForState(id, ['connecting'], 10_000);
  await Promise.all([a.connectAudio(id), b.connectAudio(id)]);
  const active = await a.waitForState(id, ['active', 'failed', 'ended'], 20_000);
  check(active.state === 'active', `the call starts when both are in the room (state: ${active.state})`);
  const started = Date.now();
  const planned = Date.parse(active.endsAt!) - started;
  await new Promise((r) => setTimeout(r, 6000));
  check(a.heard.peak > 0.05 && near(a.heard.hz, 700), `A hears B (${a.heard.hz} Hz, expected 700)`);
  check(b.heard.peak > 0.05 && near(b.heard.hz, 440), `B hears A (${b.heard.hz} Hz, expected 440)`);
  const used = await t.prisma.dailyUsage.findMany({ where: { userId: { in: ids } } });
  check(used.length === 2 && used.every((u) => u.audioUsed === 1), 'each person used exactly one audio match');

  const end = await a.waitForState(id, ['ended', 'failed'], planned + 15_000);
  check(end.state === 'ended' && !!end.decisionDeadline, `the server ends the call and opens the decision (after ${Math.round((Date.now() - started) / 1000)} s)`);
  check(!end.matchId && !('revealedPhotoUrl' in end), 'nothing is revealed before both say yes');
  await a.decide(id, 'continue');
  await b.decide(id, 'continue');
  const [da, db] = await Promise.all([a.session(id), b.session(id)]);
  check(!!da.matchId && da.matchId === db.matchId, 'both see the same match');
  const n = await t.prisma.match.count({ where: { sourceRef: id } });
  check(n === 1, `exactly one match exists (${n})`);
  await Promise.all([a.disconnect(), b.disconnect()]);
  console.warn('Audio match works end to end.');
  await t.app.close();
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
