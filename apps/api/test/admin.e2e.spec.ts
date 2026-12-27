import { PHOTO_CHECK_CONSENT_VERSION, SELFIE_POSES, type SelfiePose } from '@mila/shared';
import sharp from 'sharp';
import { newId } from '../src/common/ids';
import { totpCode } from '../src/modules/admin/totp';
import { ModerationService } from '../src/modules/admin/moderation.service';
import { StaffService } from '../src/modules/admin/staff.service';
import { createApp, makeUser, resetDb, type Ctx } from './helpers';

const H = { 'X-Mila-Admin': '1' };

describe('S04 admin console', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createApp();
  });
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));

  /** Creates a staff account and walks through the first sign-in, like a person would. */
  async function staff(role: 'moderator' | 'admin' = 'moderator', username: string = role) {
    await ctx.app.get(StaffService).create({ username, role, password: 'first-password-123' });
    const enroll = await ctx.http.post('/v1/admin/login').set(H).send({ username, password: 'first-password-123' }).expect(200);
    expect(enroll.body).toMatchObject({ step: 'enroll', secret: expect.stringMatching(/^[A-Z2-7]{32}$/) });
    const secret = enroll.body.secret as string;
    const r = await ctx.http.post('/v1/admin/login').set(H).send({ username, password: 'first-password-123', code: totpCode(secret), newPassword: 'my-own-long-password' }).expect(200);
    const raw = r.headers['set-cookie']![0]!;
    const row = await ctx.prisma.staffAccount.findUniqueOrThrow({ where: { username } });
    return { id: row.id, secret, raw, auth: { ...H, Cookie: raw.split(';')[0]! } };
  }
  const report = (from: { auth: { Authorization: string } }, about: string, reason = 'harassment') =>
    ctx.http.post('/v1/reports').set(from.auth).send({ userId: about, context: 'profile', reason, details: 'was rude' }).expect(201);

  describe('signing in', () => {
    it('needs password, authenticator code and a new password the first time', async () => {
      const s = await staff('admin');
      expect(s.raw).toMatch(/HttpOnly/);
      expect(s.raw).toMatch(/SameSite=Strict/);
      const me = await ctx.http.get('/v1/admin/session').set(s.auth).expect(200);
      expect(me.body).toEqual({ username: 'admin', role: 'admin' });
      await ctx.http.post('/v1/admin/login').set(H).send({ username: 'admin', password: 'first-password-123', code: totpCode(s.secret) }).expect(401);
      const row = await ctx.prisma.staffAccount.findFirstOrThrow();
      expect(JSON.stringify(row, (_k, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain(s.secret);
    });

    it('refuses a code that was already used, a wrong code and a missing code with the same answer', async () => {
      const s = await staff('admin');
      const tries = [totpCode(s.secret), '000000', undefined];
      const answers = [];
      for (const code of tries) answers.push((await ctx.http.post('/v1/admin/login').set(H).send({ username: 'admin', password: 'my-own-long-password', code }).expect(401)).body.error.message);
      answers.push((await ctx.http.post('/v1/admin/login').set(H).send({ username: 'nobody', password: 'x' }).expect(401)).body.error.message);
      expect(new Set(answers).size).toBe(1);
      const next = totpCode(s.secret, Date.now() + 30_000);
      await ctx.http.post('/v1/admin/login').set(H).send({ username: 'admin', password: 'my-own-long-password', code: next }).expect(200);
    });

    it('locks the account after 5 wrong tries', async () => {
      await staff('admin');
      await ctx.redis.client.flushdb();
      for (let i = 0; i < 5; i++) await ctx.http.post('/v1/admin/login').set(H).send({ username: 'admin', password: 'wrong' }).expect(401);
      await ctx.http.post('/v1/admin/login').set(H).send({ username: 'admin', password: 'wrong' }).expect(429);
    });

    it('is closed to app users, to signed-out staff, to disabled staff and to other websites', async () => {
      const user = await makeUser(ctx);
      await ctx.prisma.user.update({ where: { id: user.userId }, data: { role: 'admin' } });
      await ctx.http.get('/v1/admin/reports').set(user.auth).expect(401);
      const s = await staff();
      await ctx.http.post('/v1/admin/logout').set({ Cookie: s.auth.Cookie }).expect(403); // no X-Mila-Admin header
      await ctx.http.post('/v1/admin/logout').set(s.auth).expect(204);
      await ctx.http.get('/v1/admin/reports').set(s.auth).expect(401);
      const s2 = await staff('moderator', 'second');
      await ctx.app.get(StaffService).disable('second');
      await ctx.http.get('/v1/admin/reports').set(s2.auth).expect(401);
    });
  });

  it('keeps phone numbers, settings, the audit log and unbanning for admins', async () => {
    const mod = await staff('moderator');
    const u = await makeUser(ctx);
    await ctx.http.post(`/v1/admin/users/${u.userId}/phone`).set(mod.auth).send({ reason: 'police request 12' }).expect(403);
    await ctx.http.get('/v1/admin/config').set(mod.auth).expect(403);
    await ctx.http.put('/v1/admin/config/live_audio_enabled').set(mod.auth).send({ value: false }).expect(403);
    await ctx.http.get('/v1/admin/audit').set(mod.auth).expect(403);
    await ctx.http.post(`/v1/admin/users/${u.userId}/actions`).set(mod.auth).send({ action: 'unban', reason: 'mistake' }).expect(403);
    const view = await ctx.http.get(`/v1/admin/users/${u.userId}`).set(mod.auth).expect(200);
    expect(JSON.stringify(view.body)).not.toContain(u.phone.slice(3));

    const admin = await staff('admin');
    const p = await ctx.http.post(`/v1/admin/users/${u.userId}/phone`).set(admin.auth).send({ reason: 'police request 12' }).expect(200);
    expect(p.body).toEqual({ phone: u.phone });
    expect(await ctx.prisma.auditEvent.findFirst({ where: { action: 'admin.phone_viewed', actorId: admin.id, targetId: u.userId } })).toMatchObject({ meta: { reason: 'police request 12' } });
  });

  it('sorts the queue by urgency and shows the evidence without naming the reporter', async () => {
    const mod = await staff();
    const [a, b, c] = [await makeUser(ctx, { name: 'Asha' }), await makeUser(ctx, { name: 'Binu' }), await makeUser(ctx, { name: 'Chitra' })];
    await report(a, b.userId, 'other');
    await report(a, c.userId, 'underage');
    const q = await ctx.http.get('/v1/admin/reports').set(mod.auth).expect(200);
    expect(q.body.items.map((r: { reason: string }) => r.reason)).toEqual(['underage', 'other']);
    const one = await ctx.http.get(`/v1/admin/reports/${q.body.items[1].id}`).set(mod.auth).expect(200);
    expect(one.body).toMatchObject({ reason: 'other', details: 'was rude', reported: { userId: b.userId, firstName: 'Binu' } });
    expect(one.body.evidence[0].kind).toBe('profile_snapshot');
    expect(JSON.stringify(one.body)).not.toContain('Asha');
    expect(await ctx.prisma.auditEvent.count({ where: { action: 'admin.report_viewed', actorId: mod.id } })).toBe(1);
  });

  it('bans: signs the person out everywhere, ends matches, closes every open report, and writes the audit log', async () => {
    const mod = await staff();
    const [a, b, c, bad] = [await makeUser(ctx), await makeUser(ctx), await makeUser(ctx), await makeUser(ctx)];
    const [userLo, userHi] = [c.userId, bad.userId].sort() as [string, string];
    await ctx.prisma.match.create({ data: { id: newId(), userLo, userHi, source: 'swipe' } });
    await report(a, bad.userId);
    const id = (await report(b, bad.userId)).body.reportId as string;
    await ctx.http.post(`/v1/admin/reports/${id}/resolve`).set(mod.auth).send({ decision: 'ban' }).expect(400); // reason needed
    await ctx.http.post(`/v1/admin/reports/${id}/resolve`).set(mod.auth).send({ decision: 'ban', reason: 'threats', closeOthers: true }).expect(200);
    await ctx.http.get('/v1/me').set(bad.auth).expect(401);
    expect(await ctx.prisma.report.count({ where: { status: 'actioned', assignedTo: mod.id } })).toBe(2);
    expect(await ctx.prisma.match.count({ where: { status: 'active' } })).toBe(0);
    expect(await ctx.prisma.auditEvent.count({ where: { action: 'admin.ban', actorId: mod.id, targetId: bad.userId } })).toBe(1);
    await ctx.http.post(`/v1/admin/reports/${id}/resolve`).set(mod.auth).send({ decision: 'dismiss', reason: 'again' }).expect(409);
  });

  it('tells a restricted person, takes one appeal, and lifts the restriction when it is overturned', async () => {
    const mod = await staff();
    const u = await makeUser(ctx);
    expect((await ctx.http.get('/v1/me').set(u.auth)).body.notice).toBeNull();
    await ctx.http.post(`/v1/admin/users/${u.userId}/actions`).set(mod.auth).send({ action: 'restrict_all', reason: 'internal note', days: 7 }).expect(200);
    const n = (await ctx.http.get('/v1/me').set(u.auth).expect(200)).body.notice;
    expect(n).toMatchObject({ kind: 'all', appeal: 'none' });
    expect(Date.parse(n.until) - Date.now()).toBeGreaterThan(6.9 * 86400_000);
    expect(JSON.stringify(n)).not.toContain('internal note');
    const send = () => ctx.http.post('/v1/me/appeals').set(u.auth).send({ message: 'I think this is a mistake.' });
    await send().expect(201);
    await send().expect(409);
    expect((await ctx.http.get('/v1/me').set(u.auth)).body.notice.appeal).toBe('open');
    const q = await ctx.http.get('/v1/admin/appeals').set(mod.auth).expect(200);
    expect(q.body.items[0]).toMatchObject({ message: 'I think this is a mistake.', action: 'restrict_all', userId: u.userId });
    await ctx.http.post(`/v1/admin/appeals/${q.body.items[0].id}`).set(mod.auth).send({ decision: 'overturned', reason: 'agreed' }).expect(200);
    expect((await ctx.http.get('/v1/me').set(u.auth)).body.notice).toBeNull();
    await ctx.http.get('/v1/discover/candidates').set(u.auth).expect(200);
    await send().expect(409); // nothing to appeal
  });

  it('lifts a restriction when its time is up, but not a newer one without an end', async () => {
    const mod = await staff();
    const [a, b] = [await makeUser(ctx), await makeUser(ctx)];
    const act = (id: string, body: object) => ctx.http.post(`/v1/admin/users/${id}/actions`).set(mod.auth).send({ reason: 'test', ...body }).expect(200);
    await act(a.userId, { action: 'restrict_live', days: 1 });
    await act(b.userId, { action: 'restrict_all', days: 1 });
    await act(b.userId, { action: 'restrict_all' });
    const svc = ctx.app.get(ModerationService);
    expect(await svc.liftExpired()).toBe(0);
    expect(await svc.liftExpired(new Date(Date.now() + 2 * 86400_000))).toBe(1);
    expect(await ctx.prisma.user.findUnique({ where: { id: a.userId } })).toMatchObject({ status: 'active', liveRestricted: false });
    expect(await ctx.prisma.user.findUnique({ where: { id: b.userId } })).toMatchObject({ status: 'restricted' });
  });

  it('never brings back a deleted account', async () => {
    const mod = await staff('admin');
    const u = await makeUser(ctx);
    await ctx.http.delete('/v1/me').set(u.auth).expect(202);
    for (const action of ['clear', 'unban', 'restrict_all', 'ban']) await ctx.http.post(`/v1/admin/users/${u.userId}/actions`).set(mod.auth).send({ action, reason: 'test' }).expect(409);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: u.userId } })).status).toBe('deleted');
  });

  it('lets only an admin find someone by phone number and delete the account for them', async () => {
    const mod = await staff('moderator');
    const admin = await staff('admin');
    const u = await makeUser(ctx);
    await ctx.http.post('/v1/admin/users/find').set(mod.auth).send({ phone: u.phone }).expect(403);
    expect((await ctx.http.post('/v1/admin/users/find').set(admin.auth).send({ phone: u.phone }).expect(200)).body).toEqual({ userId: u.userId });
    await ctx.http.post('/v1/admin/users/find').set(admin.auth).send({ phone: '+919811111111' }).expect(404);
    await ctx.http.post(`/v1/admin/users/${u.userId}/delete`).set(mod.auth).send({ reason: 'asked by email' }).expect(403);
    await ctx.http.post(`/v1/admin/users/${u.userId}/delete`).set(admin.auth).send({ reason: 'asked by email' }).expect(202);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { id: u.userId } })).status).toBe('deleted');
    expect(await ctx.prisma.auditEvent.count({ where: { action: 'admin.account_deleted', actorId: admin.id } })).toBe(1);
    expect(JSON.stringify(await ctx.prisma.auditEvent.findMany(), (_k, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain(u.phone.slice(3));
  });

  it('reviews waiting photos', async () => {
    const mod = await staff();
    const u = await makeUser(ctx);
    const photos = await ctx.prisma.profilePhoto.findMany({ where: { userId: u.userId } });
    await ctx.prisma.profilePhoto.updateMany({ data: { state: 'pending', reviewedAt: null } });
    const q = await ctx.http.get('/v1/admin/photos').set(mod.auth).expect(200);
    expect(q.body.items).toHaveLength(2);
    expect(q.body.items[0].url).toMatch(/^http/);
    await ctx.http.post(`/v1/admin/photos/${photos[0]!.id}`).set(mod.auth).send({ decision: 'approve' }).expect(200);
    await ctx.http.post(`/v1/admin/photos/${photos[1]!.id}`).set(mod.auth).send({ decision: 'reject', reason: 'not a person' }).expect(200);
    expect((await ctx.prisma.profilePhoto.findMany({ orderBy: { position: 'asc' } })).map((p) => p.state)).toEqual(['approved', 'rejected']);
    await ctx.http.post(`/v1/admin/photos/${photos[1]!.id}`).set(mod.auth).send({ decision: 'approve' }).expect(409);
  });

  it('reviews selfies: records every look, and gives the badge only to the photos the reviewer saw', async () => {
    const mod = await staff();
    await ctx.prisma.appConfig.update({ where: { key: 'photo_check_enabled' }, data: { value: true } });
    ctx.config.invalidate();
    const selfie = await sharp({ create: { width: 300, height: 400, channels: 3, background: '#C98' } }).jpeg().toBuffer();
    const send = async () => {
      const u = await makeUser(ctx);
      const s = await ctx.http.post('/v1/me/photo-check/start').set(u.auth).send({ consentVersion: PHOTO_CHECK_CONSENT_VERSION }).expect(201);
      const url = new URL(s.body.uploadUrl);
      await ctx.http.put(url.pathname + url.search).set(s.body.headers).send(selfie).expect(200);
      await ctx.http.post('/v1/me/photo-check/submit').set(u.auth).expect(202);
      return { ...u, pose: s.body.pose as SelfiePose };
    };
    const check = async (u: { auth: { Authorization: string } }) => (await ctx.http.get('/v1/me').set(u.auth).expect(200)).body.photoCheck;
    const [good, bad] = [await send(), await send()];

    await ctx.http.get('/v1/admin/selfies').set(good.auth).expect(401);
    expect((await ctx.http.get('/v1/admin/overview').set(mod.auth).expect(200)).body.selfies).toBe(2);
    const q = await ctx.http.get('/v1/admin/selfies').set(mod.auth).expect(200);
    expect(q.body.items.map((x: { userId: string }) => x.userId)).toEqual([good.userId, bad.userId]);
    expect(JSON.stringify(q.body)).not.toContain('http'); // the list shows no faces, so nobody looks without a record
    const [one, two] = q.body.items as { id: string }[];

    const open = await ctx.http.get(`/v1/admin/selfies/${one!.id}`).set(mod.auth).expect(200);
    expect(open.body).toMatchObject({ userId: good.userId, pose: SELFIE_POSES[good.pose], rejectedBefore: 0, selfieUrl: expect.stringMatching(/^http/) });
    expect(open.body.photos).toHaveLength(2);
    expect(await ctx.prisma.auditEvent.count({ where: { action: 'admin.selfie_viewed', actorId: mod.id, targetId: one!.id } })).toBe(1);

    const decide = (id: string, body: object) => ctx.http.post(`/v1/admin/selfies/${id}`).set(mod.auth).send(body);
    await decide(one!.id, { decision: 'approve' }).expect(400);
    await decide(one!.id, { decision: 'approve', photoIds: [] }).expect(400);
    await decide(two!.id, { decision: 'reject', reason: 'ugly' }).expect(400);
    await decide(one!.id, { decision: 'approve', photoIds: open.body.photos.map((p: { id: string }) => p.id) }).expect(200);
    await decide(two!.id, { decision: 'reject', reason: 'not_same_person' }).expect(200);
    await decide(one!.id, { decision: 'reject', reason: 'pose' }).expect(409);
    expect((await check(good)).status).toBe('verified');
    expect(await check(bad)).toMatchObject({ status: 'rejected', reason: 'not_same_person' });
    await ctx.http.get(`/v1/admin/selfies/${one!.id}`).set(mod.auth).expect(404);
    expect((await ctx.http.get('/v1/admin/selfies').set(mod.auth).expect(200)).body.items).toEqual([]);
  });

  it('answers complaints, and the person reads the answer in the app', async () => {
    const mod = await staff();
    const u = await makeUser(ctx);
    const other = await makeUser(ctx);
    await ctx.http.post('/v1/me/grievances').set(u.auth).send({ category: 'account', message: 'Please help me with this' }).expect(201);
    const urgent = await ctx.http.post('/v1/me/grievances').set(u.auth).send({ category: 'intimate_image', message: 'Someone shared my photo' }).expect(201);
    expect(Date.parse(urgent.body.dueAt) - Date.now()).toBeLessThanOrEqual(2 * 3600_000);
    const q = await ctx.http.get('/v1/admin/grievances').set(mod.auth).expect(200);
    expect(q.body.items.map((g: { category: string }) => g.category)).toEqual(['intimate_image', 'account']);
    await ctx.http.post(`/v1/admin/grievances/${urgent.body.id}`).set(mod.auth).send({ response: 'We removed it and closed the account.' }).expect(200);
    const mine = await ctx.http.get('/v1/me/grievances').set(u.auth).expect(200);
    expect(mine.body[0]).toMatchObject({ status: 'resolved', response: 'We removed it and closed the account.' });
    expect((await ctx.http.get('/v1/me/grievances').set(other.auth).expect(200)).body).toEqual([]);
  });

  it('changes settings and kill switches at once, with checked values', async () => {
    const admin = await staff('admin');
    const put = (k: string, value: unknown) => ctx.http.put(`/v1/admin/config/${k}`).set(admin.auth).send({ value });
    await put('login_enabled', 'no').expect(400);
    await put('swipes_per_day', -1).expect(400);
    await put('made_up', 1).expect(404);
    await put('constructor', 1).expect(404);
    await put('login_enabled', false).expect(200);
    await ctx.http.post('/v1/auth/otp/start').send({ phone: '+919812345678' }).expect(403);
    const audit = await ctx.http.get('/v1/admin/audit').set(admin.auth).expect(200);
    expect(audit.body.items[0]).toMatchObject({ action: 'admin.config_changed', actor: 'admin', meta: { key: 'login_enabled', from: true, to: false } });
  });

  it('counts what is waiting', async () => {
    const mod = await staff();
    const [a, b] = [await makeUser(ctx), await makeUser(ctx)];
    await report(a, b.userId, 'underage');
    expect((await ctx.http.get('/v1/admin/overview').set(mod.auth).expect(200)).body).toMatchObject({ reports: 1, urgentReports: 1, appeals: 0, grievances: 0, overdueGrievances: 0, photos: 0 });
  });
});
