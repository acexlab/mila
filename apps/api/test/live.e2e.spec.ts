import { newId } from '../src/common/ids';
import { LiveSessionsService } from '../src/modules/live/live-sessions.service';
import { MatcherService } from '../src/modules/live/matcher.service';
import { RetentionService } from '../src/modules/jobs/retention.service';
import { OutboxPublisher } from '../src/infra/outbox.publisher';
import { createApp, makeUser, resetDb, type Ctx, type UserSpec } from './helpers';

describe('L01 queue + matcher, L02 decisions, L03 audio, L04 random chat, L05 safety', () => {
  let ctx: Ctx;
  let matcher: MatcherService;
  let sessions: LiveSessionsService;
  beforeAll(async () => {
    ctx = await createApp();
    matcher = ctx.app.get(MatcherService);
    sessions = ctx.app.get(LiveSessionsService);
  });
  afterAll(async () => ctx.app.close());
  beforeEach(async () => {
    await resetDb(ctx);
    ctx.livekit.failCreate = false;
  });

  const man = (s: UserSpec = {}) => makeUser(ctx, { gender: 'man', show: ['woman'], ...s });
  const woman = (s: UserSpec = {}) => makeUser(ctx, { gender: 'woman', show: ['man'], ...s });
  const join = (u: { auth: Record<string, string> }, mode: 'audio' | 'chat') => ctx.http.post(`/v1/live/${mode}/join`).set(u.auth);
  const current = async (u: { auth: Record<string, string> }) => (await ctx.http.get('/v1/live/current').set(u.auth).expect(200)).body;
  const hook = (event: string, room: string, identity?: string) =>
    ctx.http.post('/v1/livekit/webhook').set('Authorization', 'valid-signature').set('Content-Type', 'application/webhook+json').send(JSON.stringify({ event, room, identity }));

  async function pairChat() {
    const a = await man({ interests: ['music', 'cinema', 'trekking'] });
    const b = await woman({ interests: ['music', 'cinema', 'cooking'], name: 'Meera' });
    await join(a, 'chat').expect(200);
    await join(b, 'chat').expect(200);
    expect(await matcher.tick('chat', 1)).toBe(1);
    const ca = await current(a);
    expect(ca.state).toBe('session');
    return { a, b, sessionId: ca.session.sessionId as string, dto: ca.session };
  }

  it('random chat: pairs two compatible people, partner DTO is blurred-only, quota consumed at start', async () => {
    const { a, dto } = await pairChat();
    expect(dto.partner).toEqual({ firstName: 'Meera', age: 26, city: 'Kochi', blurredPhotoUrl: expect.stringContaining('blur.jpg'), sharedInterests: expect.arrayContaining(['Music', 'Cinema']), commonGround: [], icebreakers: [] });
    expect(JSON.stringify(dto)).not.toMatch(/display\.jpg|thumb\.jpg|phone|birth/);
    expect(dto.state).toBe('active');
    const usage = await ctx.prisma.dailyUsage.findFirst({ where: { userId: a.userId } });
    expect(usage?.chatsUsed).toBe(1);
  });

  it('join checks: kill switch, already in session, quota, live restriction', async () => {
    const { a } = await pairChat();
    const r = await join(a, 'chat').expect(409);
    expect(r.body.error.code).toBe('ALREADY_IN_SESSION');
    await ctx.prisma.appConfig.update({ where: { key: 'live_audio_enabled' }, data: { value: false } });
    ctx.config.invalidate();
    const c = await man();
    expect((await join(c, 'audio').expect(503)).body.error.code).toBe('MODE_DISABLED');
    const d = await woman();
    await ctx.prisma.user.update({ where: { id: d.userId }, data: { liveRestricted: true } });
    expect((await join(d, 'chat').expect(403)).body.error.reason).toBe('RESTRICTED');
    const e = await woman();
    await ctx.prisma.dailyUsage.create({ data: { userId: e.userId, usageDate: new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) + 'T00:00:00Z'), chatsUsed: 10 } });
    expect((await join(e, 'chat').expect(429)).body.error.code).toBe('QUOTA_EXCEEDED');
  });

  it('filtered messages never reach the partner; skip ends the session for both', async () => {
    const { a, b, sessionId } = await pairChat();
    await ctx.http.post(`/v1/live/sessions/${sessionId}/messages`).set(a.auth).send({ clientMsgId: newId(), body: 'biryani obviously' }).expect(201);
    const bad = await ctx.http.post(`/v1/live/sessions/${sessionId}/messages`).set(a.auth).send({ clientMsgId: newId(), body: 'my number is 9847012345' }).expect(400);
    expect(bad.body.error.message).toBe("This message can't be sent");
    const seen = await ctx.http.get(`/v1/live/sessions/${sessionId}/messages`).set(b.auth).expect(200);
    expect(seen.body.map((m: { body: string }) => m.body)).toEqual(['biryani obviously']);
    const outbox = await ctx.prisma.outboxEvent.findMany({ where: { type: 'live.chat.message' } });
    expect(outbox).toHaveLength(1);
    expect(await ctx.prisma.liveChatMessage.count({ where: { filtered: true } })).toBe(1); // kept for moderation

    await ctx.http.post(`/v1/live/sessions/${sessionId}/skip`).set(b.auth).expect(200);
    const s = await ctx.prisma.liveSession.findUniqueOrThrow({ where: { id: sessionId } });
    expect(s).toMatchObject({ state: 'ended', endReason: 'skipped', endedBy: b.userId });
    await ctx.http.post(`/v1/live/sessions/${sessionId}/messages`).set(a.auth).send({ clientMsgId: newId(), body: 'hello?' }).expect(409);
    const ended = await ctx.prisma.outboxEvent.findFirstOrThrow({ where: { type: 'live.ended' } });
    expect((ended.payload as { data: { reason: string } }).data.reason).toBe('left'); // "They moved on", no detail
    // The skipper can re-join, and the same pair is not matched again within 24 h.
    await join(b, 'chat').expect(200);
    await join(a, 'chat').expect(200);
    expect(await matcher.tick('chat', 1)).toBe(0);
  });

  it('early Like from both creates exactly one chat match', async () => {
    const { a, b, sessionId } = await pairChat();
    const r1 = await ctx.http.post(`/v1/live/sessions/${sessionId}/like`).set(a.auth).expect(200);
    expect(r1.body.matched).toBe(false);
    const [r2, r3] = await Promise.all([
      ctx.http.post(`/v1/live/sessions/${sessionId}/like`).set(b.auth),
      ctx.http.post(`/v1/live/sessions/${sessionId}/like`).set(a.auth),
    ]);
    expect([r2.body.matched, r3.body.matched]).toContain(true);
    expect(await ctx.prisma.match.count({ where: { source: 'chat' } })).toBe(1);
    const dto = await ctx.http.get(`/v1/live/sessions/${sessionId}`).set(a.auth).expect(200);
    expect(dto.body.matchId).toBeTruthy();
    expect(dto.body.revealedPhotoUrl).toContain('thumb.jpg');
  });

  /** The same two people match somewhere else (Discover), before or during a Live session. */
  const matchElsewhere = (a: string, b: string) =>
    ctx.prisma.match.create({ data: { id: newId(), userLo: a < b ? a : b, userHi: a < b ? b : a, source: 'swipe', status: 'active' } });

  it('people who are already matched are not paired again in either mode, until they unmatch', async () => {
    const a = await man();
    const b = await woman();
    const m = await matchElsewhere(a.userId, b.userId);
    for (const mode of ['chat', 'audio'] as const) {
      await join(a, mode).expect(200);
      await join(b, mode).expect(200);
      expect(await matcher.tick(mode, 1)).toBe(0);
    }
    const c = await woman(); // someone new still gets paired
    await join(c, 'audio').expect(200);
    expect(await matcher.tick('audio', 1)).toBe(1);
    expect((await ctx.prisma.liveParticipant.findMany({ where: { isActive: true } })).map((p) => p.userId).sort()).toEqual([a.userId, c.userId].sort());
    await sessions.end((await ctx.prisma.liveSession.findFirstOrThrow()).id, 'left', a.userId);
    await ctx.prisma.match.update({ where: { id: m.id }, data: { status: 'unmatched', endedAt: new Date() } });
    await join(a, 'chat').expect(200);
    await join(b, 'chat').expect(200);
    expect(await matcher.tick('chat', 1)).toBe(1);
  });

  it('two people who match on Discover during a random chat still reach the match when both tap Like', async () => {
    const { a, b, sessionId } = await pairChat();
    const m = await matchElsewhere(a.userId, b.userId);
    const see = async (u: typeof a) => (await ctx.http.get(`/v1/live/sessions/${sessionId}`).set(u.auth).expect(200)).body;
    await ctx.http.post(`/v1/live/sessions/${sessionId}/like`).set(a.auth).expect(200);
    expect(await see(b)).toMatchObject({ state: 'active', matchId: null }); // one Like reveals nothing
    const r = await ctx.http.post(`/v1/live/sessions/${sessionId}/like`).set(b.auth).expect(200);
    expect(r.body).toMatchObject({ matched: true, matchId: m.id });
    for (const u of [a, b]) expect(await see(u)).toMatchObject({ state: 'decided', matchId: m.id, revealedPhotoUrl: expect.stringContaining('thumb.jpg') });
    expect(await ctx.prisma.match.count()).toBe(1);
  });

  it('after a Live session, an older match shows only when both said yes', async () => {
    for (const answer of ['continue', 'pass'] as const) {
      const { a, b, sessionId } = await pairChat();
      const m = await matchElsewhere(a.userId, b.userId);
      await sessions.end(sessionId, 'completed', null);
      await ctx.http.post(`/v1/live/sessions/${sessionId}/decision`).set(a.auth).send({ decision: 'continue' }).expect(200);
      await ctx.http.post(`/v1/live/sessions/${sessionId}/decision`).set(b.auth).send({ decision: answer }).expect(200);
      const dto = (await ctx.http.get(`/v1/live/sessions/${sessionId}`).set(a.auth).expect(200)).body;
      expect(dto).toMatchObject({ state: 'decided', matchId: answer === 'continue' ? m.id : null });
      expect('revealedPhotoUrl' in dto).toBe(answer === 'continue');
    }
  });

  it('audio: connecting → both joined via signed webhook → active; quota only on start; decisions → one match', async () => {
    const a = await man();
    const b = await woman();
    await join(a, 'audio').expect(200);
    await join(b, 'audio').expect(200);
    expect(await matcher.tick('audio', 1)).toBe(1);
    const s0 = await ctx.prisma.liveSession.findFirstOrThrow();
    expect(s0.state).toBe('connecting');
    expect(ctx.livekit.rooms.has(s0.providerRoom!)).toBe(true);
    const tok = await ctx.http.post(`/v1/live/sessions/${s0.id}/token`).set(a.auth).expect(200);
    expect(tok.body.token).toBe(`token:${s0.providerRoom}:${a.userId}`);
    expect(await ctx.prisma.dailyUsage.count()).toBe(0);
    await ctx.http.post('/v1/livekit/webhook').set('Authorization', 'forged').send({ event: 'participant_joined' }).expect(401);
    await hook('participant_joined', s0.providerRoom!, a.userId).expect(200);
    await hook('participant_joined', s0.providerRoom!, b.userId).expect(200);
    const s1 = await ctx.prisma.liveSession.findUniqueOrThrow({ where: { id: s0.id } });
    expect(s1.state).toBe('active');
    expect(s1.endsAt!.getTime() - s1.startedAt!.getTime()).toBe(60_000);
    expect((await ctx.prisma.dailyUsage.findFirstOrThrow({ where: { userId: a.userId } })).audioUsed).toBe(1);

    // Decision before the end is refused; the server ends the call at ends_at.
    await ctx.http.post(`/v1/live/sessions/${s0.id}/decision`).set(a.auth).send({ decision: 'continue' }).expect(409);
    await ctx.prisma.liveSession.update({ where: { id: s0.id }, data: { endsAt: new Date(Date.now() - 1) } });
    await sessions.sweep();
    expect((await ctx.prisma.liveSession.findUniqueOrThrow({ where: { id: s0.id } })).state).toBe('ended');
    expect(ctx.livekit.rooms.has(s0.providerRoom!)).toBe(false);

    // Duplicate / concurrent decisions can't create two matches or change an answer.
    const reqs = await Promise.all([
      ctx.http.post(`/v1/live/sessions/${s0.id}/decision`).set(a.auth).send({ decision: 'continue' }),
      ctx.http.post(`/v1/live/sessions/${s0.id}/decision`).set(a.auth).send({ decision: 'continue' }),
      ctx.http.post(`/v1/live/sessions/${s0.id}/decision`).set(b.auth).send({ decision: 'continue' }),
      ctx.http.post(`/v1/live/sessions/${s0.id}/decision`).set(b.auth).send({ decision: 'pass' }),
    ]);
    reqs.forEach((r) => expect(r.status).toBe(200));
    expect(await ctx.prisma.liveDecisionRow.count({ where: { sessionId: s0.id } })).toBe(2);
    const bDecision = await ctx.prisma.liveDecisionRow.findFirstOrThrow({ where: { sessionId: s0.id, userId: b.userId } });
    expect(await ctx.prisma.match.count()).toBe(bDecision.decision === 'continue' ? 1 : 0);
    const s2 = await ctx.prisma.liveSession.findUniqueOrThrow({ where: { id: s0.id } });
    expect(s2.state).toBe('decided');
    await ctx.http.post(`/v1/live/sessions/${s0.id}/decision`).set(a.auth).send({ decision: 'pass' }).expect(200);
    expect((await ctx.prisma.liveDecisionRow.findFirstOrThrow({ where: { sessionId: s0.id, userId: a.userId } })).decision).toBe('continue');
  });

  it('audio connect timeout and LiveKit failures use no quota', async () => {
    const a = await man();
    const b = await woman();
    await join(a, 'audio').expect(200);
    await join(b, 'audio').expect(200);
    await matcher.tick('audio', 1);
    const s = await ctx.prisma.liveSession.findFirstOrThrow();
    await ctx.prisma.liveSession.update({ where: { id: s.id }, data: { matchedAt: new Date(Date.now() - 16_000) } });
    await sessions.sweep();
    expect(await ctx.prisma.liveSession.findUniqueOrThrow({ where: { id: s.id } })).toMatchObject({ state: 'failed', endReason: 'connect_failed' });
    expect(await ctx.prisma.dailyUsage.count()).toBe(0);
    expect(await ctx.prisma.liveParticipant.count({ where: { isActive: true } })).toBe(0);

    ctx.livekit.failCreate = true;
    const c = await man();
    const d = await woman();
    await join(c, 'audio').expect(200);
    await join(d, 'audio').expect(200);
    await matcher.tick('audio', 1);
    const s2 = await ctx.prisma.liveSession.findFirstOrThrow({ where: { NOT: { id: s.id } } });
    expect(s2).toMatchObject({ state: 'failed', endReason: 'connect_failed' });
  });

  it('report during a chat ends the session, blocks, and stores the chat excerpt', async () => {
    const { a, b, sessionId } = await pairChat();
    await ctx.http.post(`/v1/live/sessions/${sessionId}/messages`).set(b.auth).send({ clientMsgId: newId(), body: 'you are ugly' }).expect(201);
    const rep = await ctx.http.post('/v1/reports').set(a.auth).send({ userId: b.userId, context: 'random_chat', contextId: sessionId, reason: 'harassment' }).expect(201);
    expect(await ctx.prisma.liveSession.findUniqueOrThrow({ where: { id: sessionId } })).toMatchObject({ state: 'ended', endReason: 'reported' });
    expect(await ctx.prisma.block.count({ where: { blockerId: a.userId, blockedId: b.userId } })).toBe(1);
    const ev = await ctx.prisma.reportEvidence.findFirstOrThrow({ where: { reportId: rep.body.reportId, kind: 'chat_excerpt' } });
    expect(JSON.stringify(ev.snapshot)).toContain('you are ugly');
    // Blocked pair is never paired again.
    await ctx.redis.client.del(`live:recent:${a.userId}`, `live:recent:${b.userId}`);
    await join(a, 'chat').expect(200);
    await join(b, 'chat').expect(200);
    expect(await matcher.tick('chat', 1)).toBe(0);
  });

  it('a Live report can name only the session: the server resolves the anonymous partner', async () => {
    const { a, b, sessionId } = await pairChat();
    await ctx.http.post('/v1/reports').set(a.auth).send({ context: 'random_chat', contextId: sessionId, reason: 'harassment' }).expect(201);
    expect(await ctx.prisma.block.count({ where: { blockerId: a.userId, blockedId: b.userId } })).toBe(1);
    expect(await ctx.prisma.liveSession.findUniqueOrThrow({ where: { id: sessionId } })).toMatchObject({ endReason: 'reported' });
    // Not a participant: looks like any missing session.
    const c = await man();
    await ctx.http.post('/v1/reports').set(c.auth).send({ context: 'random_chat', contextId: sessionId, reason: 'other' }).expect(404);
    // Outside Live, userId stays required.
    await ctx.http.post('/v1/reports').set(a.auth).send({ context: 'profile', reason: 'other' }).expect(400);
  });

  it('kill switch drains the queue', async () => {
    const a = await man();
    await join(a, 'chat').expect(200);
    await ctx.prisma.appConfig.update({ where: { key: 'live_chat_enabled' }, data: { value: false } });
    ctx.config.invalidate();
    await matcher.tick('chat', 1);
    expect(await ctx.redis.client.zcard('live:queue:chat:1')).toBe(0);
    expect((await current(a)).state).toBe('idle');
  });

  it('queue timeout after 60 s', async () => {
    const a = await man();
    await join(a, 'audio').expect(200);
    await matcher.tick('audio', 1, Date.now() + 61_000);
    expect((await current(a)).state).toBe('timeout');
  });

  it('simulated 200 users: nobody in two sessions, no blocked pairs, preferences respected both ways', async () => {
    const users: { userId: string; gender: string; show: string[]; age: number; ageMin: number; ageMax: number; auth: Record<string, string> }[] = [];
    const genders = ['man', 'woman'] as const;
    for (let i = 0; i < 200; i++) {
      const g = genders[i % 2]!;
      const age = 20 + (i % 15);
      const spec = { gender: g, show: [g === 'man' ? 'woman' : 'man'] as ('man' | 'woman')[], age, ageMin: 18, ageMax: 30 + (i % 10) };
      const u = await makeUser(ctx, spec);
      users.push({ userId: u.userId, gender: g, show: spec.show, age, ageMin: spec.ageMin, ageMax: spec.ageMax, auth: u.auth });
    }
    // Some blocks among them.
    const blocked = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const x = users[i * 2]!.userId;
      const y = users[i * 2 + 1]!.userId;
      await ctx.prisma.block.create({ data: { blockerId: x, blockedId: y } });
      blocked.add([x, y].sort().join('|'));
    }
    const started = Date.now();
    await Promise.all(users.map((u) => join(u, 'chat').expect(200)));
    let created = 0;
    for (let i = 0; i < 5; i++) created += await matcher.tick('chat', 1);
    const elapsed = Date.now() - started;
    const sessionsRows = await ctx.prisma.liveSession.findMany();
    expect(sessionsRows.length).toBe(created);
    expect(created).toBeGreaterThan(70);
    const seen = new Set<string>();
    const byId = new Map(users.map((u) => [u.userId, u]));
    for (const s of sessionsRows) {
      for (const id of [s.userLo, s.userHi]) {
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
      expect(blocked.has([s.userLo, s.userHi].join('|'))).toBe(false);
      const x = byId.get(s.userLo)!;
      const y = byId.get(s.userHi)!;
      expect(x.show).toContain(y.gender);
      expect(y.show).toContain(x.gender);
      expect(y.age).toBeGreaterThanOrEqual(x.ageMin);
      expect(y.age).toBeLessThanOrEqual(x.ageMax);
      expect(x.age).toBeGreaterThanOrEqual(y.ageMin);
      expect(x.age).toBeLessThanOrEqual(y.ageMax);
    }
    expect(elapsed).toBeLessThan(10_000);
  }, 120_000);

  it('outbox publishes once and retention cleans backdated rows', async () => {
    await pairChat();
    const n = await ctx.app.get(OutboxPublisher).publishBatch();
    expect(n).toBeGreaterThan(0);
    expect(await ctx.app.get(OutboxPublisher).publishBatch()).toBe(0);
    const old = new Date(Date.now() - 31 * 86400_000);
    await ctx.prisma.otpChallenge.create({ data: { id: newId(), phoneHash: 'x', codeHash: 'y', expiresAt: old, createdAt: old } });
    const s = await ctx.prisma.liveSession.findFirstOrThrow();
    await ctx.prisma.liveSession.update({ where: { id: s.id }, data: { endedAt: old } });
    await ctx.prisma.liveChatMessage.create({ data: { id: newId(), sessionId: s.id, senderId: s.userLo, clientMsgId: newId(), body: 'old line' } });
    const r = await ctx.app.get(RetentionService).runAll();
    expect(r.otp).toBeGreaterThanOrEqual(1);
    expect(r.liveChat).toBe(1);
  });
});
