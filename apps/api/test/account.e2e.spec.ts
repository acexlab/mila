import { newId, pair } from '../src/common/ids';
import { PUSH_SENDER, PushService, type PushNote } from '../src/infra/push.service';
import { ExportService } from '../src/modules/account/export.service';
import { RetentionService } from '../src/modules/jobs/retention.service';
import { bearer, createApp, login, makeUser, resetDb, type Ctx } from './helpers';

describe('P03 data rights and C03 push', () => {
  let ctx: Ctx;
  let exports: ExportService;
  beforeAll(async () => {
    ctx = await createApp();
    exports = ctx.app.get(ExportService);
  });
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));

  it('exports my own data and nothing about anyone else', async () => {
    const me = await makeUser(ctx, { name: 'Nikhil', gender: 'man', show: ['woman'] });
    const other = await makeUser(ctx, { name: 'Zubaida', gender: 'woman', show: ['man'] });
    const [userLo, userHi] = pair(me.userId, other.userId);
    const matchId = newId();
    await ctx.prisma.match.create({ data: { id: matchId, userLo, userHi, source: 'swipe' } });
    await ctx.prisma.message.create({ data: { id: newId(), matchId, senderId: me.userId, clientMsgId: newId(), body: 'my own words' } });
    await ctx.prisma.message.create({ data: { id: newId(), matchId, senderId: other.userId, clientMsgId: newId(), body: 'her private words' } });
    await ctx.prisma.report.create({ data: { id: newId(), reporterId: other.userId, reportedId: me.userId, context: 'profile', reason: 'other', details: 'secret complaint' } });

    const asked = await ctx.http.post('/v1/me/export').set(me.auth).expect(202);
    expect(asked.body).toMatchObject({ status: 'pending', downloadUrl: null });
    await ctx.http.post('/v1/me/export').set(me.auth).expect(202);
    expect(await ctx.prisma.dataExport.count()).toBe(1);
    expect(await exports.processPending()).toBe(1);

    const ready = await ctx.http.get('/v1/me/export').set(me.auth).expect(200);
    expect(ready.body.status).toBe('ready');
    const url = new URL(ready.body.downloadUrl);
    const file = await ctx.http.get(url.pathname + url.search).expect(200);
    expect(file.headers['content-type']).toContain('application/json');
    expect(file.body.account.phone).toBe(me.phone);
    expect(file.body.profile.firstName).toBe('Nikhil');
    expect(file.body.photos[0].jpegBase64.length).toBeGreaterThan(100);
    expect(file.body.messagesYouSent.map((m: { text: string }) => m.text)).toEqual(['my own words']);
    const text = JSON.stringify(file.body);
    for (const secret of ['Zubaida', other.userId, other.phone, 'her private words', 'secret complaint', matchId]) expect(text).not.toContain(secret);

    const theirs = await ctx.http.get('/v1/me/export').set(other.auth).expect(200);
    expect(theirs.body).toEqual({ status: 'none', downloadUrl: null, expiresAt: null });
  });

  it('deletes exports after 24 hours', async () => {
    const me = await makeUser(ctx);
    await ctx.http.post('/v1/me/export').set(me.auth).expect(202);
    await exports.processPending();
    const url = new URL((await ctx.http.get('/v1/me/export').set(me.auth)).body.downloadUrl);
    const run = await ctx.app.get(RetentionService).runAll(new Date(Date.now() + 25 * 3600_000));
    expect(run.exports).toBe(1);
    expect(await ctx.prisma.dataExport.count()).toBe(0);
    await ctx.http.get(url.pathname + url.search).expect(404);
  });

  it('withdrawing the privacy notice starts account deletion', async () => {
    const me = await makeUser(ctx);
    await ctx.http.post('/v1/me/consents/withdraw').set(me.auth).send({ doc: 'guidelines' }).expect(400);
    await ctx.http.post('/v1/me/consents/withdraw').set(me.auth).send({ doc: 'privacy' }).expect(202);
    await ctx.http.get('/v1/me').set(me.auth).expect(401);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: me.userId } })).status).toBe('deleted');
    expect((await ctx.prisma.consent.findFirstOrThrow({ where: { userId: me.userId, doc: 'privacy' } })).withdrawnAt).not.toBeNull();
  });

  it('a phone gets no more pushes after signing out, until someone signs in on it again', async () => {
    const [ann, bo] = [await makeUser(ctx, { gender: 'woman' }), await makeUser(ctx, { gender: 'man' })];
    const register = (who: { access: string }) => ctx.http.post('/v1/me/push-tokens').set(bearer(who.access)).send({ token: 'shared-phone-123', platform: 'ios' }).expect(204);
    const sender = ctx.app.get<{ send: (t: string[], n: PushNote) => Promise<string[]> }>(PUSH_SENDER);
    const sent = jest.spyOn(sender, 'send').mockResolvedValue([]);
    const push = ctx.app.get(PushService);
    await register(ann);
    expect(await push.send([ann.userId], 'chat.message')).toBe(1);
    await ctx.http.post('/v1/auth/logout').set(bearer(ann.access)).expect(204);
    expect(await push.send([ann.userId], 'chat.message')).toBe(0);
    await register(bo);
    expect(await push.send([bo.userId], 'chat.message')).toBe(1);
    expect(await push.send([ann.userId], 'chat.message')).toBe(0);
    sent.mockRestore();
  });

  it('push carries no names or text, drops dead tokens and survives an outage', async () => {
    const me = await login(ctx);
    for (const token of ['good-token-123', 'dead-token-123']) await ctx.http.post('/v1/me/push-tokens').set(bearer(me.access)).send({ token, platform: 'android' }).expect(204);
    const sender = ctx.app.get<{ send: (t: string[], n: PushNote) => Promise<string[]> }>(PUSH_SENDER);
    const spy = jest.spyOn(sender, 'send').mockResolvedValueOnce(['dead-token-123']);
    const push = ctx.app.get(PushService);
    expect(await push.send([me.userId], 'chat.message')).toBe(1);
    expect(spy.mock.calls[0]![1]).toEqual({ title: 'MILA', body: 'You have a new message', kind: 'message' });
    expect((await ctx.prisma.pushToken.findMany()).map((t) => t.token)).toEqual(['good-token-123']);
    expect(await push.send([me.userId], 'live.matched')).toBe(0);
    spy.mockRejectedValueOnce(new Error('fcm down'));
    await expect(push.send([me.userId], 'match.created')).resolves.toBe(0);
    spy.mockRestore();
  });
});
