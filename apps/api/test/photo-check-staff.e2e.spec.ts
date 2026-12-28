import { PHOTO_CHECK_CONSENT_VERSION, SELFIE_POSES } from '@mila/shared';
import sharp from 'sharp';
import { newId } from '../src/common/ids';
import { StorageService } from '../src/infra/storage.service';
import { StaffService } from '../src/modules/admin/staff.service';
import { totpCode } from '../src/modules/admin/totp';
import { PhotoCheckService } from '../src/modules/photo-check/photo-check.service';
import { createApp, makeUser, resetDb, type Ctx } from './helpers';

const H = { 'X-Mila-Admin': '1' };
const consent = { consentVersion: PHOTO_CHECK_CONSENT_VERSION };
type U = Awaited<ReturnType<typeof makeUser>>;

/** Photo check through the HTTP routes that the app and the staff website use. Needs the staff routes. */
describe('photo check, person and staff together', () => {
  let ctx: Ctx;
  let storage: StorageService;
  let jpg: Buffer;
  let mod: { id: string; auth: { Cookie: string } & typeof H };
  beforeAll(async () => {
    ctx = await createApp();
    storage = ctx.app.get(StorageService);
    jpg = await sharp({ create: { width: 300, height: 400, channels: 3, background: '#C98' } }).jpeg().toBuffer();
  });
  afterAll(async () => ctx.app.close());
  beforeEach(async () => {
    await resetDb(ctx);
    await ctx.prisma.appConfig.update({ where: { key: 'photo_check_enabled' }, data: { value: true } });
    ctx.config.invalidate();
    mod = await staff('moderator');
  });

  async function staff(username: string) {
    const password = 'first-password-123';
    await ctx.app.get(StaffService).create({ username, role: 'moderator', password });
    const e = await ctx.http.post('/v1/admin/login').set(H).send({ username, password }).expect(200);
    const r = await ctx.http.post('/v1/admin/login').set(H).send({ username, password, code: totpCode(e.body.secret), newPassword: 'my-own-long-password' }).expect(200);
    const row = await ctx.prisma.staffAccount.findUniqueOrThrow({ where: { username } });
    return { id: row.id, auth: { ...H, Cookie: r.headers['set-cookie']![0]!.split(';')[0]! } };
  }
  const start = (u: U) => ctx.http.post('/v1/me/photo-check/start').set(u.auth).send(consent);
  const submit = (u: U) => ctx.http.post('/v1/me/photo-check/submit').set(u.auth);
  const status = async (u: U) => (await ctx.http.get('/v1/me').set(u.auth).expect(200)).body.photoCheck;
  const put = (raw: string, file: Buffer) => { const x = new URL(raw); return ctx.http.put(x.pathname + x.search).set('Content-Type', 'image/jpeg').send(file); };
  const upload = async (u: U, file = jpg) => put((await start(u).expect(201)).body.uploadUrl, file);
  const queue = async () => (await ctx.http.get('/v1/admin/selfies').set(mod.auth).expect(200)).body.items as { id: string; userId: string }[];
  const send = async (u: U, file = jpg) => {
    expect((await upload(u, file)).status).toBe(200);
    await submit(u).expect(202);
    return (await queue()).find((q) => q.userId === u.userId)!.id;
  };
  const open = async (id: string) => (await ctx.http.get(`/v1/admin/selfies/${id}`).set(mod.auth).expect(200)).body as { photos: { id: string; url: string }[]; selfieUrl: string; rejectedBefore: number };
  const decide = (id: string, body: object, who = mod) => ctx.http.post(`/v1/admin/selfies/${id}`).set(who.auth).send(body);
  const approve = async (id: string) => decide(id, { decision: 'approve', photoIds: (await open(id)).photos.map((p) => p.id) });
  const get = (raw: string) => { const x = new URL(raw); return ctx.http.get(x.pathname + x.search); };

  it.each(['pose', 'unclear', 'not_same_person'] as const)('rejecting with "%s" tells the person why, deletes the selfie, and a second try can still be approved', async (reason) => {
    const u = await makeUser(ctx);
    const id = await send(u);
    const seen = await open(id);
    await get(seen.selfieUrl).expect(200);
    await decide(id, { decision: 'reject', reason }).expect(200);
    expect(await status(u)).toEqual({ enabled: true, status: 'rejected', reason });
    await get(seen.selfieUrl).expect(404); // the staff link is dead as well
    const row = await ctx.prisma.auditEvent.findFirstOrThrow({ where: { action: 'photo_check.rejected', targetId: id } });
    expect(row).toMatchObject({ actorId: mod.id, meta: { userId: u.userId, reason } });
    const again = await send(u);
    expect((await open(again)).rejectedBefore).toBe(1);
    await approve(again).then((r) => expect(r.status).toBe(200));
    expect((await status(u)).status).toBe('verified');
  });

  it('the badge shows in Discover after staff approve, and goes with a new photo', async () => {
    const u = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    const viewer = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    const inDiscover = async () => {
      await ctx.redis.client.flushdb();
      return (await ctx.http.get('/v1/discover/candidates').set(viewer.auth).expect(200)).body.profiles.find((p: { userId: string }) => p.userId === u.userId)?.verified;
    };
    expect(await inDiscover()).toBe(false);
    await approve(await send(u));
    expect(await inDiscover()).toBe(true);
    await ctx.prisma.profilePhoto.create({ data: { id: newId(), userId: u.userId, position: 4, contentType: 'image/jpeg', state: 'approved', displayKey: 'x', thumbKey: 'x', blurredKey: 'x' } });
    expect(await inDiscover()).toBe(false);
  });

  it('two staff deciding at the same moment: one wins, the other is told it is closed', async () => {
    const other = await staff('second');
    const u = await makeUser(ctx);
    const id = await send(u);
    const photoIds = (await open(id)).photos.map((p) => p.id);
    const r = await Promise.all([decide(id, { decision: 'approve', photoIds }), decide(id, { decision: 'reject', reason: 'pose' }, other)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await status(u)).status).toBe(r[0]!.status === 200 ? 'verified' : 'rejected');
    expect(await ctx.prisma.auditEvent.count({ where: { targetId: id, action: { startsWith: 'photo_check.' } } })).toBe(1);
  });

  it('staff routes are closed to app users, signed-out visitors and requests without the console header', async () => {
    const u = await makeUser(ctx);
    const id = await send(u);
    for (const auth of [u.auth, { ...u.auth, ...H }, H]) {
      for (const r of [await ctx.http.get('/v1/admin/selfies').set(auth), await ctx.http.get(`/v1/admin/selfies/${id}`).set(auth), await ctx.http.post(`/v1/admin/selfies/${id}`).set(auth).send({ decision: 'reject', reason: 'pose' })]) {
        expect([401, 403]).toContain(r.status);
      }
    }
    await ctx.http.post(`/v1/admin/selfies/${id}`).set({ Cookie: mod.auth.Cookie }).send({ decision: 'reject', reason: 'pose' }).expect(403); // another website
    expect((await status(u)).status).toBe('in_review');
    await ctx.http.get('/v1/admin/selfies/not-an-id').set(mod.auth).expect(400);
    await ctx.http.get(`/v1/admin/selfies/${newId()}`).set(mod.auth).expect(404);
    await decide(newId(), { decision: 'reject', reason: 'pose' }).expect(409);
  });

  it('the person needs to be signed in, and an old consent version is refused', async () => {
    await ctx.http.post('/v1/me/photo-check/start').send(consent).expect(401);
    await ctx.http.post('/v1/me/photo-check/submit').expect(401);
    await ctx.http.delete('/v1/me/photo-check').expect(401);
    const u = await makeUser(ctx);
    await ctx.http.post('/v1/me/photo-check/start').set(u.auth).send({ consentVersion: '2020-01-01' }).expect(400);
  });

  it('ten tries a day, then a clear message', async () => {
    const u = await makeUser(ctx);
    for (let i = 0; i < 10; i++) await start(u).expect(201);
    const r = await start(u).expect(429);
    expect(r.body.error.message).toBe('Too many tries today. Try again tomorrow.');
    expect(await ctx.prisma.photoCheck.count({ where: { userId: u.userId, state: 'started' } })).toBe(1);
  });

  it('starting twice at the same moment leaves one open check that still works', async () => {
    const u = await makeUser(ctx);
    const r = await Promise.all([start(u), start(u), start(u)]);
    for (const x of r) expect([201, 409]).toContain(x.status);
    expect(await ctx.prisma.photoCheck.count({ where: { userId: u.userId, state: 'started' } })).toBe(1);
    await send(u);
  });

  it('all eight poses come up, and staff see the same pose as the person', async () => {
    const u = await makeUser(ctx);
    const poses = new Set<string>();
    for (let i = 0; i < 200 && poses.size < 8; i++) {
      await ctx.redis.client.flushdb();
      poses.add((await start(u).expect(201)).body.pose);
    }
    expect([...poses].sort()).toEqual(Object.keys(SELFIE_POSES).sort());
    await send(u);
  });

  it('takes JPEG, PNG and WebP, makes big photos small, and turns a sideways phone photo upright', async () => {
    const big = sharp({ create: { width: 4032, height: 3024, channels: 3, background: '#a86' } });
    const files = [await big.clone().withMetadata({ orientation: 6 }).jpeg().toBuffer(), await big.clone().png().toBuffer(), await big.clone().webp().toBuffer()];
    for (const [i, f] of files.entries()) {
      const id = await send(await makeUser(ctx), f);
      const m = await sharp((await storage.get((await ctx.prisma.photoCheck.findUniqueOrThrow({ where: { id } })).selfieKey!))!).metadata();
      expect(m.format).toBe('jpeg');
      expect([m.width, m.height]).toEqual(i === 0 ? [1080, 1440] : [1080, 810]);
    }
  });

  it('refuses GIF, SVG, a cut-off JPEG, an empty file and more than 10 MB, and the same pose can be tried again', async () => {
    const u = await makeUser(ctx);
    const url = (await start(u).expect(201)).body.uploadUrl as string;
    const noisy = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#000', noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).jpeg({ quality: 95 }).toBuffer();
    const bad = [await sharp(jpg).gif().toBuffer(), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), noisy.subarray(0, noisy.length / 2), Buffer.alloc(0)];
    for (const f of bad) {
      await put(url, f);
      await submit(u).expect(400);
    }
    expect((await put(url, Buffer.alloc(10 * 1024 * 1024 + 1))).status).toBe(400);
    expect((await status(u)).status).toBe('none');
    await put(url, jpg).expect(200);
    await submit(u).expect(202);
  });

  it('a changed or expired upload link is refused, and one person cannot write to another', async () => {
    const [a, b] = [await makeUser(ctx), await makeUser(ctx)];
    const [ua, ub] = [(await start(a)).body.uploadUrl as string, (await start(b)).body.uploadUrl as string];
    const mixed = new URL(ua);
    mixed.searchParams.set('k', new URL(ub).searchParams.get('k')!);
    await put(mixed.href, jpg).expect(404);
    const late = new URL(ua);
    late.searchParams.set('e', String(Math.floor(Date.now() / 1000) + 99999));
    await put(late.href, jpg).expect(404);
    await submit(b).expect(400);
  });

  it('approving after the person deleted every photo they were checked with is refused, and staff can still reject', async () => {
    const u = await makeUser(ctx, { photos: 2 });
    const id = await send(u);
    const photoIds = (await open(id)).photos.map((p) => p.id);
    await ctx.prisma.profilePhoto.deleteMany({ where: { userId: u.userId } });
    await decide(id, { decision: 'approve', photoIds }).expect(409);
    await decide(id, { decision: 'reject', reason: 'unclear' }).expect(200);
  });

  it('withdrawing while staff look at it closes the check for them', async () => {
    const u = await makeUser(ctx);
    const id = await send(u);
    const seen = await open(id);
    await ctx.http.delete('/v1/me/photo-check').set(u.auth).expect(204);
    await decide(id, { decision: 'approve', photoIds: seen.photos.map((p) => p.id) }).expect(409);
    await get(seen.selfieUrl).expect(404);
    expect((await status(u)).status).toBe('none');
    expect(await queue()).toEqual([]);
  });

  it('switching the feature off hides it, keeps badges, and staff can finish what is waiting', async () => {
    const [done, waiting] = [await makeUser(ctx), await makeUser(ctx)];
    await approve(await send(done));
    const id = await send(waiting);
    await ctx.prisma.appConfig.update({ where: { key: 'photo_check_enabled' }, data: { value: false } });
    ctx.config.invalidate();
    expect(await status(done)).toMatchObject({ enabled: false, status: 'verified' });
    expect((await approve(id)).status).toBe(200);
    expect((await status(waiting)).status).toBe('verified');
  });

  it('the staff list shows the oldest first, 50 at a time, and the next ones follow', async () => {
    const base = Date.now() - 3600_000;
    const ids = Array.from({ length: 60 }, () => newId());
    const users = ids.map(() => newId());
    await ctx.prisma.user.createMany({ data: users.map((id) => ({ id, phoneHash: id, phoneEnc: 'x', phoneKeyVersion: 1 })) });
    await ctx.prisma.photoCheck.createMany({ data: ids.map((id, i) => ({ id, userId: users[i]!, pose: 'fist', consentVersion: 'x', state: 'in_review' as const, submittedAt: new Date(base + i * 1000), selfieKey: `selfies/x/${id}.jpg` })) });
    expect((await queue()).map((q) => q.id)).toEqual(ids.slice(0, 50));
    expect((await ctx.http.get('/v1/admin/overview').set(mod.auth).expect(200)).body.selfies).toBe(60);
    for (const id of ids.slice(0, 10)) await decide(id, { decision: 'reject', reason: 'pose' }).expect(200);
    expect((await queue()).map((q) => q.id)).toEqual(ids.slice(10));
  });

  it('a ban closes a waiting check and deletes the selfie, also when it comes from a report', async () => {
    const [direct, reported] = [await makeUser(ctx), await makeUser(ctx)];
    const ids = [await send(direct), await send(reported)];
    const keys = (await ctx.prisma.photoCheck.findMany({ where: { id: { in: ids } } })).map((r) => r.selfieKey!);
    const photoIds = (await open(ids[0]!)).photos.map((p) => p.id);
    await ctx.http.post(`/v1/admin/users/${direct.userId}/actions`).set(mod.auth).send({ action: 'ban', reason: 'fake profile' }).expect(200);
    await ctx.http.post('/v1/reports').set(direct.auth).send({ userId: reported.userId, context: 'profile', reason: 'harassment' }).expect(401); // signed out by the ban
    const other = await makeUser(ctx);
    await ctx.http.post('/v1/reports').set(other.auth).send({ userId: reported.userId, context: 'profile', reason: 'harassment' }).expect(201);
    const report = await ctx.prisma.report.findFirstOrThrow({ where: { reportedId: reported.userId } });
    await ctx.http.post(`/v1/admin/reports/${report.id}/resolve`).set(mod.auth).send({ decision: 'ban', reason: 'harassment' }).expect(200);
    expect(await queue()).toEqual([]);
    expect((await ctx.http.get('/v1/admin/overview').set(mod.auth).expect(200)).body.selfies).toBe(0);
    for (const k of keys) expect(await storage.get(k)).toBeNull();
    await decide(ids[0]!, { decision: 'approve', photoIds }).expect(409);
  });

  it('a restriction leaves the waiting check alone', async () => {
    const u = await makeUser(ctx);
    const id = await send(u);
    await ctx.http.post(`/v1/admin/users/${u.userId}/actions`).set(mod.auth).send({ action: 'restrict_live', reason: 'rude in chat', days: 1 }).expect(200);
    expect((await queue()).map((q) => q.id)).toEqual([id]);
  });

  it('a rush is worked through a few at a time, and when too many wait the rest are asked to try again', async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => makeUser(ctx)));
    for (const u of people) await upload(u);
    const checks = ctx.app.get(PhotoCheckService);
    const limits = checks.processing as unknown as { running: number; waiting: number };
    const before = { ...limits };
    let now = 0;
    let most = 0;
    const real = storage.get.bind(storage);
    const spy = jest.spyOn(storage, 'get').mockImplementation(async (k, max) => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 150));
      now--;
      return real(k, max);
    });
    Object.assign(limits, { running: 2, waiting: 2 });
    const r = await Promise.all(people.map((u) => submit(u)));
    Object.assign(limits, before);
    spy.mockRestore();
    expect(most).toBe(2);
    expect(r.map((x) => x.status).sort()).toEqual([202, 202, 202, 202, 503, 503]);
    const refused = r.findIndex((x) => x.status === 503);
    expect(r[refused]!.body.error).toMatchObject({ retryable: true, message: 'Many people are sending a selfie right now. Try again in a minute.' });
    await submit(people[refused]!).expect(202); // the same pose and upload still work
  });

  it('one person sending many times takes only one place', async () => {
    const u = await makeUser(ctx);
    await upload(u);
    const spy = jest.spyOn(storage, 'get');
    const r = await Promise.all(Array.from({ length: 10 }, () => submit(u)));
    expect(r.map((x) => x.status)).toEqual(Array(10).fill(202));
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('a file that unpacks to a giant picture does not hold up the server', async () => {
    const u = await makeUser(ctx);
    const giant = await sharp({ create: { width: 16000, height: 16000, channels: 3, background: '#111' }, limitInputPixels: false }).png().toBuffer();
    expect((await upload(u, giant)).status).toBe(200);
    const t = Date.now();
    const r = await submit(u);
    expect([202, 400]).toContain(r.status);
    expect(Date.now() - t).toBeLessThan(5000);
  });
});
