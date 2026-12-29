import { newId } from '../src/common/ids';
import { createApp, makeUser, resetDb, type Ctx } from './helpers';

const ids = (body: { profiles: { userId: string }[] }) => body.profiles.map((p) => p.userId);
const swipe = (ctx: Ctx, auth: Record<string, string>, targetId: string, action = 'like') =>
  ctx.http.post('/v1/discover/swipes').set(auth).set('Idempotency-Key', `k-${newId()}`).send({ targetId, action });

describe('D01 quotas, D02 candidates, D03 swipes, C02 chat, S01 safety', () => {
  let ctx: Ctx;
  beforeAll(async () => (ctx = await createApp()));
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));

  it('applies every hard filter in both directions', async () => {
    const me = await makeUser(ctx, { gender: 'man', show: ['woman'], age: 27, ageMin: 22, ageMax: 30, city: 'Kochi' });
    const ok = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 25 });
    const wrongGender = await makeUser(ctx, { gender: 'man', show: ['man', 'woman'], age: 25 });
    const notInterestedInMe = await makeUser(ctx, { gender: 'woman', show: ['woman'], age: 25 });
    const tooOld = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 35 });
    const iAmTooOld = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 24, ageMax: 25 });
    const otherCityOnly = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 25, city: 'Thrissur', cityPrefs: ['Thrissur'], plan: 'premium' });
    const onePhoto = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 25, photos: 1 });
    const paused = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 25 });
    await ctx.prisma.preference.update({ where: { userId: paused.userId }, data: { paused: true } });
    const banned = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 25 });
    await ctx.prisma.user.update({ where: { id: banned.userId }, data: { status: 'banned' } });
    const blockedMe = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 25 });
    await ctx.prisma.block.create({ data: { blockerId: blockedMe.userId, blockedId: me.userId } });
    const unverified = await makeUser(ctx, { gender: 'woman', show: ['man'], age: 25 });
    await ctx.prisma.ageVerification.deleteMany({ where: { userId: unverified.userId } });

    const r = await ctx.http.get('/v1/discover/candidates').set(me.auth).expect(200);
    expect(ids(r.body)).toEqual([ok.userId]);
    for (const x of [wrongGender, notInterestedInMe, tooOld, iAmTooOld, otherCityOnly, onePhoto, paused, banned, blockedMe, unverified]) {
      expect(ids(r.body)).not.toContain(x.userId);
    }
    const card = r.body.profiles[0];
    expect(Object.keys(card).sort()).toEqual(['age', 'city', 'commonGround', 'firstName', 'intent', 'interests', 'photos', 'prompts', 'sharedInterestIds', 'userId', 'verified']);
  });

  it('paginates with a stable cursor', async () => {
    const me = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    for (let i = 0; i < 25; i++) await makeUser(ctx, { gender: 'woman', show: ['man'], photos: 2 });
    const p1 = await ctx.http.get('/v1/discover/candidates').set(me.auth).expect(200);
    expect(p1.body.profiles).toHaveLength(20);
    const p2 = await ctx.http.get(`/v1/discover/candidates?cursor=${p1.body.nextCursor}`).set(me.auth).expect(200);
    expect(p2.body.profiles).toHaveLength(5);
    expect(new Set([...ids(p1.body), ...ids(p2.body)]).size).toBe(25);
    expect(p2.body.nextCursor).toBeNull();
  });

  it('50 parallel swipes never exceed the daily limit of 20', async () => {
    const me = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    const targets: string[] = [];
    for (let i = 0; i < 50; i++) targets.push((await makeUser(ctx, { gender: 'woman', show: ['man'], photos: 2 })).userId);
    const res = await Promise.all(targets.map((t) => swipe(ctx, me.auth, t, 'pass')));
    const ok = res.filter((r) => r.status === 200).length;
    const quota = res.filter((r) => r.status === 429 && r.body.error.code === 'QUOTA_EXCEEDED').length;
    expect(ok).toBe(20);
    expect(quota).toBe(30);
    expect(await ctx.prisma.swipe.count({ where: { actorId: me.userId } })).toBe(20);
  });

  it('simultaneous mutual likes create exactly one match', async () => {
    for (let round = 0; round < 5; round++) {
      const a = await makeUser(ctx, { gender: 'man', show: ['woman'] });
      const b = await makeUser(ctx, { gender: 'woman', show: ['man'] });
      const [ra, rb] = await Promise.all([swipe(ctx, a.auth, b.userId), swipe(ctx, b.auth, a.userId)]);
      expect([ra.status, rb.status]).toEqual([200, 200]);
      expect([ra.body.matched, rb.body.matched].filter(Boolean).length).toBeGreaterThanOrEqual(1);
      const [lo, hi] = [a.userId, b.userId].sort();
      expect(await ctx.prisma.match.count({ where: { userLo: lo, userHi: hi } })).toBe(1);
      expect(await ctx.prisma.outboxEvent.count({ where: { type: 'match.created' } })).toBe(round + 1);
    }
  });

  it('undo: last swipe within 30 s, not after a match, quota not refunded', async () => {
    const a = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    const b = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    const c = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    await swipe(ctx, a.auth, b.userId, 'pass').expect(200);
    const u = await ctx.http.post('/v1/discover/undo').set(a.auth).expect(200);
    expect(u.body.undoneTargetId).toBe(b.userId);
    expect((await ctx.prisma.dailyUsage.findFirst({ where: { userId: a.userId } }))?.swipesUsed).toBe(1);
    await swipe(ctx, c.auth, a.userId, 'like').expect(200);
    const m = await swipe(ctx, a.auth, c.userId, 'like').expect(200);
    expect(m.body.matched).toBe(true);
    await ctx.http.post('/v1/discover/undo').set(a.auth).expect(409);
  });

  it('chat: send, filter first 20 messages, idempotent client ids, read receipts', async () => {
    const a = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    const b = await makeUser(ctx, { gender: 'woman', show: ['man'], name: 'Anjali' });
    await swipe(ctx, b.auth, a.userId).expect(200);
    const m = await swipe(ctx, a.auth, b.userId).expect(200);
    const list = await ctx.http.get('/v1/matches').set(a.auth).expect(200);
    expect(list.body[0]).toMatchObject({ matchId: m.body.matchId, source: 'swipe', partner: { firstName: 'Anjali' } });
    const clientMsgId = newId();
    const s1 = await ctx.http.post(`/v1/matches/${m.body.matchId}/messages`).set(a.auth).send({ clientMsgId, body: 'hey!' }).expect(201);
    const s2 = await ctx.http.post(`/v1/matches/${m.body.matchId}/messages`).set(a.auth).send({ clientMsgId, body: 'hey!' }).expect(201);
    expect(s2.body.id).toBe(s1.body.id);
    const bad = await ctx.http.post(`/v1/matches/${m.body.matchId}/messages`).set(a.auth).send({ clientMsgId: newId(), body: 'call 9847012345' }).expect(400);
    expect(bad.body.error).toMatchObject({ message: "This message can't be sent", reason: 'MESSAGE_BLOCKED' });
    const bList = await ctx.http.get('/v1/matches').set(b.auth).expect(200);
    expect(bList.body[0].unread).toBe(1);
    await ctx.http.post(`/v1/matches/${m.body.matchId}/read`).set(b.auth).expect(200);
    const msgs = await ctx.http.get(`/v1/matches/${m.body.matchId}/messages`).set(b.auth).expect(200);
    expect(msgs.body.messages).toHaveLength(1);
    expect(msgs.body.messages[0]).toMatchObject({ fromMe: false, body: 'hey!', status: 'read' });
  });

  it('blocked users get no delivery and no error that reveals the block; reports also block', async () => {
    const a = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    const b = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    await swipe(ctx, b.auth, a.userId).expect(200);
    const m = await swipe(ctx, a.auth, b.userId).expect(200);
    await ctx.http.post('/v1/blocks').set(b.auth).send({ userId: a.userId }).expect(204);
    const r = await ctx.http.post(`/v1/matches/${m.body.matchId}/messages`).set(a.auth).send({ clientMsgId: newId(), body: 'hello?' }).expect(404);
    expect(r.body.error.message).not.toMatch(/block/i);
    expect((await ctx.http.get('/v1/matches').set(a.auth)).body).toEqual([]);
    // Unmatched by an unmatch looks exactly the same to the other person.
    const c = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    await swipe(ctx, c.auth, a.userId).expect(200);
    const m2 = await swipe(ctx, a.auth, c.userId).expect(200);
    await ctx.http.post(`/v1/matches/${m2.body.matchId}/unmatch`).set(c.auth).expect(204);
    const r2 = await ctx.http.post(`/v1/matches/${m2.body.matchId}/messages`).set(a.auth).send({ clientMsgId: newId(), body: 'hello?' }).expect(404);
    expect(r2.body.error).toEqual({ ...r.body.error, correlationId: r2.body.error.correlationId });

    const d = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    const rep = await ctx.http.post('/v1/reports').set(d.auth).send({ userId: a.userId, context: 'profile', reason: 'harassment' }).expect(201);
    expect(rep.body.blocked).toBe(true);
    expect(await ctx.prisma.block.count({ where: { blockerId: d.userId, blockedId: a.userId } })).toBe(1);
    const evidence = await ctx.prisma.reportEvidence.findMany({ where: { reportId: rep.body.reportId } });
    expect(evidence.map((e) => e.kind)).toContain('profile_snapshot');
    const blocks = await ctx.http.get('/v1/blocks').set(b.auth).expect(200);
    expect(blocks.body[0]).toEqual({ userId: a.userId, firstName: 'Test', blockedAt: expect.any(String) });
  });

  it('auto-moderation: 3 distinct reporters → restrict_live, 5 → restrict_all; underage → restrict_live at once', async () => {
    const target = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    for (let i = 0; i < 3; i++) {
      const r = await makeUser(ctx, { gender: 'woman', show: ['man'] });
      await ctx.http.post('/v1/reports').set(r.auth).send({ userId: target.userId, context: 'profile', reason: 'fake_or_scam' }).expect(201);
    }
    let t = await ctx.prisma.user.findUniqueOrThrow({ where: { id: target.userId } });
    expect(t).toMatchObject({ liveRestricted: true, status: 'active' });
    for (let i = 0; i < 2; i++) {
      const r = await makeUser(ctx, { gender: 'woman', show: ['man'] });
      await ctx.http.post('/v1/reports').set(r.auth).send({ userId: target.userId, context: 'profile', reason: 'other' }).expect(201);
    }
    t = await ctx.prisma.user.findUniqueOrThrow({ where: { id: target.userId } });
    expect(t.status).toBe('restricted');
    const kid = await makeUser(ctx);
    const r = await makeUser(ctx);
    await ctx.http.post('/v1/reports').set(r.auth).send({ userId: kid.userId, context: 'profile', reason: 'underage' }).expect(201);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: kid.userId } })).liveRestricted).toBe(true);
    expect((await ctx.prisma.report.findFirstOrThrow({ where: { reportedId: kid.userId } })).priority).toBe(0);
  });
});
