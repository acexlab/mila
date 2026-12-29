import { MATCH_QUESTIONS, PRIVATE_ANSWERS_CONSENT_VERSION as V, questionsFor } from '@mila/shared';
import { ExportService } from '../src/modules/account/export.service';
import { RetentionService } from '../src/modules/jobs/retention.service';
import { MatcherService } from '../src/modules/live/matcher.service';
import { createApp, makeUser, resetDb, type Ctx, type UserSpec } from './helpers';

describe('Personal questions and what they change', () => {
  let ctx: Ctx;
  beforeAll(async () => (ctx = await createApp()));
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));
  const man = (s: UserSpec = {}) => makeUser(ctx, { gender: 'man', show: ['woman'], ...s });
  const woman = (s: UserSpec = {}) => makeUser(ctx, { gender: 'woman', show: ['man'], ...s });
  const all = (i: number) => Object.fromEntries(questionsFor({ intent: 'long_term', interestSlugs: [] }).map((q) => [q.id, q.options[Math.min(i, q.options.length - 1)]!.id]));

  it('saves, replaces and validates answers', async () => {
    const u = await man();
    const put = (body: object) => ctx.http.put('/v1/me/match-answers').set(u.auth).send(body);
    const r = await put({ answers: [{ questionId: 'sunday', optionIds: ['home'] }, { questionId: 'care', optionIds: ['time', 'food'] }], priorities: ['care'] }).expect(200);
    expect(r.body).toEqual({ answers: { sunday: ['home'], care: ['time', 'food'] }, priorities: ['care'], privateAnswers: null, religion: null });
    await put({ answers: [{ questionId: 'sunday', optionIds: ['drive'] }], priorities: [] }).expect(200);
    expect((await ctx.http.get('/v1/me/match-answers').set(u.auth).expect(200)).body.answers).toEqual({ sunday: ['drive'] });
    await put({ answers: [{ questionId: 'faith', optionIds: ['central'] }], priorities: [] }).expect(400); // private ones have their own route
    await put({ answers: [{ questionId: 'sunday', optionIds: ['nope'] }], priorities: [] }).expect(400);
    await put({ answers: [{ questionId: 'sunday', optionIds: ['home'] }], priorities: ['care'] }).expect(400);
    await ctx.http.get('/v1/me/match-answers').expect(401);
  });

  it('limits how often answers change, so they cannot be used to probe other people', async () => {
    const u = await man();
    const put = () => ctx.http.put('/v1/me/match-answers').set(u.auth).send({ answers: [], priorities: [] });
    for (let i = 0; i < 30; i++) await put().expect(200);
    await put().expect(429);
  });

  it('private answers need consent, and withdrawing it deletes them', async () => {
    const u = await man();
    const answers = [{ questionId: 'faith', optionIds: ['central'] }];
    await ctx.http.put('/v1/me/private-answers').set(u.auth).send({ answers }).expect(400);
    await ctx.http.put('/v1/me/private-answers').set(u.auth).send({ consentVersion: 'old', answers }).expect(400);
    // Even code that forgets to check can't store one without consent.
    await expect(ctx.prisma.privateMatchAnswer.create({ data: { userId: u.userId, questionId: 'faith', optionIds: ['central'] } })).rejects.toThrow();
    const r = await ctx.http.put('/v1/me/private-answers').set(u.auth).send({ consentVersion: V, answers }).expect(200);
    expect(r.body.privateAnswers).toEqual({ faith: ['central'] });
    const gone = await ctx.http.delete('/v1/me/private-answers').set(u.auth).expect(200);
    expect(gone.body.privateAnswers).toBeNull();
    expect(await ctx.prisma.privateMatchAnswer.count()).toBe(0);
    expect((await ctx.prisma.auditEvent.findMany({ where: { targetId: u.userId, action: { startsWith: 'private_answers' } }, orderBy: { createdAt: 'asc' } })).map((a) => a.action))
      .toEqual(['private_answers.consent_given', 'private_answers.consent_withdrawn']);
  });

  it('Discover puts the best fit first, says why, and never shows private answers', async () => {
    const me = await man({ answers: all(0), priorities: ['laugh'], privateAnswers: { children: 'yes', faith: 'central' } });
    const opposite = await woman({ answers: all(3), privateAnswers: { children: 'no', faith: 'none' } });
    const unknown = await woman();
    const twin = await woman({ answers: all(0), privateAnswers: { children: 'yes', faith: 'central' } });
    const r = await ctx.http.get('/v1/discover/candidates').set(me.auth).expect(200);
    expect(r.body.profiles.map((p: { userId: string }) => p.userId)).toEqual([twin.userId, unknown.userId, opposite.userId]);
    expect(r.body.profiles[0].commonGround).toHaveLength(3);
    expect(r.body.profiles[0].commonGround[0]).toBe(MATCH_QUESTIONS.find((q) => q.id === 'laugh')!.options[0]!.both);
    expect(r.body.profiles[1].commonGround).toEqual([]);
    expect(JSON.stringify(r.body)).not.toMatch(/faith|children|central|private/i);
  });

  it('private answers alone change the order without a trace in the response', async () => {
    const me = await man({ privateAnswers: { children: 'yes', faith: 'central', smoking: 'no', drinking: 'no' } });
    const no = await woman({ privateAnswers: { children: 'no', faith: 'none', smoking: 'yes', drinking: 'yes' } });
    const yes = await woman({ privateAnswers: { children: 'yes', faith: 'central', smoking: 'no', drinking: 'no' } });
    const { profiles } = (await ctx.http.get('/v1/discover/candidates').set(me.auth).expect(200)).body;
    expect(profiles.map((p: { userId: string }) => p.userId)).toEqual([yes.userId, no.userId]);
    expect(Object.keys(profiles[0]).sort()).toEqual(Object.keys(profiles[1]).sort());
    expect(profiles[0].commonGround).toEqual([]);
  });

  it('the live matcher pairs the best fit and gives both people icebreakers', async () => {
    const me = await man({ answers: all(0), privateAnswers: { faith: 'central' } });
    const opposite = await woman({ answers: all(3) });
    const twin = await woman({ answers: all(0), privateAnswers: { faith: 'central' } });
    for (const u of [me, opposite, twin]) await ctx.http.post('/v1/live/chat/join').set(u.auth).expect(200);
    expect(await ctx.app.get(MatcherService).tick('chat', 1)).toBe(1);
    const mine = (await ctx.http.get('/v1/live/current').set(me.auth).expect(200)).body;
    const theirs = (await ctx.http.get('/v1/live/current').set(twin.auth).expect(200)).body;
    expect(theirs.session.sessionId).toBe(mine.session.sessionId);
    expect(mine.session.partner.commonGround).toHaveLength(3);
    expect(mine.session.partner.icebreakers[0].ask).toMatch(/\?$/);
    expect(JSON.stringify([mine, theirs])).not.toMatch(/faith|central/);
  });

  it('matches carry what the two share', async () => {
    const a = await man({ answers: { sunday: 'drive' } });
    const b = await woman({ answers: { sunday: 'drive' } });
    for (const [x, y] of [[a, b], [b, a]] as const) await ctx.http.post('/v1/discover/swipes').set(x.auth).set('Idempotency-Key', `k-${x.userId}`).send({ targetId: y.userId, action: 'like' }).expect(200);
    const m = (await ctx.http.get('/v1/matches').set(a.auth).expect(200)).body[0];
    expect(m.commonGround).toEqual(['You would both be on a drive by Sunday afternoon']);
    expect(m.icebreakers).toHaveLength(1);
  });

  it('nobody who finished signing up earlier is locked out, and the export and purge cover the answers', async () => {
    const old = await man();
    expect((await ctx.http.get('/v1/me').set(old.auth).expect(200)).body.missing).toEqual([]);
    const u = await man({ answers: { sunday: 'home' }, priorities: ['sunday'], privateAnswers: { faith: 'some' } });
    await ctx.http.post('/v1/me/export').set(u.auth).expect(202);
    await ctx.app.get(ExportService).processPending();
    const url = new URL((await ctx.http.get('/v1/me/export').set(u.auth)).body.downloadUrl);
    const file = (await ctx.http.get(url.pathname + url.search).expect(200)).body;
    expect(file.signUpAnswers).toEqual([{ question: "It's Sunday, 4 pm. Where do we find you?", answer: ['At home, happily doing nothing'], mattersMost: true }]);
    expect(file.privateAnswers.answers).toEqual([{ question: 'How big a part does faith play in your life?', answer: ['Some'] }]);
    await ctx.http.delete('/v1/me').set(u.auth);
    await ctx.app.get(RetentionService).purgeDeleted(new Date(Date.now() + 1000));
    expect(await ctx.prisma.matchAnswer.count({ where: { userId: u.userId } })).toBe(0);
    expect(await ctx.prisma.privateMatchAnswer.count({ where: { userId: u.userId } })).toBe(0);
  });
});
