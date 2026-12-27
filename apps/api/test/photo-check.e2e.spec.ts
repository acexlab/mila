import sharp from 'sharp';
import { PHOTO_CHECK_CONSENT_VERSION, SELFIE_POSES } from '@mila/shared';
import { newId } from '../src/common/ids';
import { StorageService } from '../src/infra/storage.service';
import { ExportService } from '../src/modules/account/export.service';
import { RetentionService } from '../src/modules/jobs/retention.service';
import { PhotoCheckService } from '../src/modules/photo-check/photo-check.service';
import { createApp, makeUser, resetDb, type Ctx } from './helpers';

const STAFF = newId();
const consent = { consentVersion: PHOTO_CHECK_CONSENT_VERSION };
const HOUR = 3600_000;

describe('photo check and the verified badge', () => {
  let ctx: Ctx;
  let checks: PhotoCheckService;
  let storage: StorageService;
  let jpg: Buffer;
  type U = Awaited<ReturnType<typeof makeUser>>;
  beforeAll(async () => {
    ctx = await createApp();
    checks = ctx.app.get(PhotoCheckService);
    storage = ctx.app.get(StorageService);
    jpg = await sharp({ create: { width: 300, height: 400, channels: 3, background: '#C98' } })
      .withExif({ IFD0: { Make: 'Phone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '9/1 58/1 0/1' } }).jpeg().toBuffer();
  });
  afterAll(async () => ctx.app.close());
  beforeEach(async () => {
    await resetDb(ctx);
    await enable(true);
  });

  const enable = async (value: boolean) => {
    await ctx.prisma.appConfig.update({ where: { key: 'photo_check_enabled' }, data: { value } });
    ctx.config.invalidate();
  };
  const start = (u: U) => ctx.http.post('/v1/me/photo-check/start').set(u.auth).send(consent);
  const submit = (u: U) => ctx.http.post('/v1/me/photo-check/submit').set(u.auth);
  const status = async (u: U) => (await ctx.http.get('/v1/me').set(u.auth).expect(200)).body.photoCheck;
  const send = async (u: U, file = jpg) => {
    const s = await start(u).expect(201);
    const url = new URL(s.body.uploadUrl);
    await ctx.http.put(url.pathname + url.search).set(s.body.headers).send(file).expect(200);
    return { url, pose: s.body.pose as string };
  };
  const inReview = async (u: U) => {
    const s = await send(u);
    await submit(u).expect(202);
    const row = await ctx.prisma.photoCheck.findFirstOrThrow({ where: { userId: u.userId, state: 'in_review' } });
    return { ...s, id: row.id, selfieKey: row.selfieKey! };
  };
  const approve = async (id: string) => {
    const open = await checks.open(STAFF, id);
    await checks.decide(STAFF, id, { decision: 'approve', photoIds: open.photos.map((p) => p.id) });
  };
  const addPhoto = (u: U, state: 'approved' | 'pending' = 'approved') =>
    ctx.prisma.profilePhoto.create({ data: { id: newId(), userId: u.userId, position: 4, contentType: 'image/jpeg', state, displayKey: 'x', thumbKey: 'x', blurredKey: 'x' } });
  const badge = async (viewer: U, u: U) => {
    await ctx.redis.client.flushdb();
    const r = await ctx.http.get('/v1/discover/candidates').set(viewer.auth).expect(200);
    return r.body.profiles.find((p: { userId: string }) => p.userId === u.userId).verified as boolean;
  };

  it('nobody has the badge until a reviewer approves the selfie, which is then deleted', async () => {
    const u = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    const viewer = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    expect(await badge(viewer, u)).toBe(false);
    expect(await status(u)).toEqual({ enabled: true, status: 'none', reason: null });

    const { id, pose, selfieKey } = await inReview(u);
    expect(Object.keys(SELFIE_POSES)).toContain(pose);
    expect((await status(u)).status).toBe('in_review');
    expect(await badge(viewer, u)).toBe(false);
    const stored = (await storage.get(selfieKey))!;
    expect((await sharp(stored).metadata()).exif).toBeUndefined();

    expect((await checks.queue()).map((q) => q.id)).toEqual([id]);
    await approve(id);
    expect((await status(u)).status).toBe('verified');
    expect(await badge(viewer, u)).toBe(true);
    expect(await storage.get(selfieKey)).toBeNull();
    expect((await ctx.prisma.photoCheck.findUniqueOrThrow({ where: { id } })).selfieKey).toBeNull();

    const actions = (await ctx.prisma.auditEvent.findMany({ where: { targetId: id }, orderBy: { id: 'asc' } })).map((a) => a.action);
    expect(actions).toEqual(['admin.selfie_viewed', 'photo_check.approved']);
    expect(await ctx.prisma.outboxEvent.count({ where: { type: 'photo_check.decided' } })).toBe(1);
    await start(u).expect(409);
  });

  it('a new photo takes the badge away, removing it brings the badge back', async () => {
    const u = await makeUser(ctx);
    await approve((await inReview(u)).id);
    const waiting = await addPhoto(u, 'pending');
    expect((await status(u)).status).toBe('verified');
    await ctx.prisma.profilePhoto.update({ where: { id: waiting.id }, data: { state: 'approved' } });
    expect((await status(u)).status).toBe('photos_changed');
    await ctx.http.delete(`/v1/me/photos/${waiting.id}`).set(u.auth).expect(204);
    expect((await status(u)).status).toBe('verified');
  });

  it('a photo swapped in while the reviewer looks is not verified', async () => {
    const u = await makeUser(ctx);
    const { id } = await inReview(u);
    const seen = await checks.open(STAFF, id);
    await addPhoto(u);
    await checks.decide(STAFF, id, { decision: 'approve', photoIds: seen.photos.map((p) => p.id) });
    expect((await status(u)).status).toBe('photos_changed');
  });

  it("a reviewer can't verify someone else's photo", async () => {
    const [u, other] = [await makeUser(ctx), await makeUser(ctx)];
    const { id } = await inReview(u);
    const theirs = await ctx.prisma.profilePhoto.findFirstOrThrow({ where: { userId: other.userId } });
    await expect(checks.decide(STAFF, id, { decision: 'approve', photoIds: [theirs.id] })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await status(u)).status).toBe('in_review');
    expect(await checks.verifiedAmong([u.userId, other.userId])).toEqual(new Set());
  });

  it('a rejection says why and allows a retry; a different person also loses an earlier badge', async () => {
    const u = await makeUser(ctx);
    await approve((await inReview(u)).id);
    await addPhoto(u);
    const second = await inReview(u);
    await checks.decide(STAFF, second.id, { decision: 'reject', reason: 'pose' });
    expect(await status(u)).toMatchObject({ status: 'rejected', reason: 'pose' });
    expect(await storage.get(second.selfieKey)).toBeNull();
    expect(await ctx.prisma.profilePhoto.count({ where: { userId: u.userId, verifiedAt: { not: null } } })).toBe(2);
    const third = await inReview(u);
    await checks.decide(STAFF, third.id, { decision: 'reject', reason: 'not_same_person' });
    expect(await ctx.prisma.profilePhoto.count({ where: { userId: u.userId, verifiedAt: { not: null } } })).toBe(0);
    await expect(checks.decide(STAFF, third.id, { decision: 'reject', reason: 'pose' })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('needs the switch, the consent, a photo and a real picture', async () => {
    const u = await makeUser(ctx);
    await enable(false);
    expect((await status(u)).enabled).toBe(false);
    await start(u).expect(503);
    await enable(true);
    await ctx.http.post('/v1/me/photo-check/start').set(u.auth).send({}).expect(400);
    await submit(u).expect(409);
    await start(u).expect(201);
    await submit(u).expect(400); // nothing uploaded
    await send(u, Buffer.from('<?php echo 1; ?>'));
    await submit(u).expect(400);
    const bare = await makeUser(ctx, { photos: 0 });
    await start(bare).expect(400);
  });

  it('allows one open check per person, also in the database, and survives a double submit', async () => {
    const u = await makeUser(ctx);
    await send(u);
    const both = await Promise.all([submit(u), submit(u)]);
    expect(both.map((r) => [r.status, r.body.status])).toEqual([[202, 'in_review'], [202, 'in_review']]);
    const row = await ctx.prisma.photoCheck.findFirstOrThrow({ where: { userId: u.userId } });
    expect(await storage.get(row.selfieKey!)).not.toBeNull();
    await start(u).expect(409);
    await expect(ctx.prisma.photoCheck.create({ data: { id: newId(), userId: u.userId, pose: 'fist', consentVersion: 'x' } })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('a pose is only good for ten minutes', async () => {
    const u = await makeUser(ctx);
    await send(u);
    await ctx.prisma.photoCheck.updateMany({ data: { createdAt: new Date(Date.now() - 12 * 60_000) } });
    await submit(u).expect(409);
  });

  it('withdrawing deletes the selfie, the badge and the records', async () => {
    const u = await makeUser(ctx);
    await approve((await inReview(u)).id);
    await addPhoto(u);
    const { selfieKey } = await inReview(u);
    await ctx.http.delete('/v1/me/photo-check').set(u.auth).expect(204);
    expect(await storage.get(selfieKey)).toBeNull();
    expect((await status(u)).status).toBe('none');
    expect(await ctx.prisma.profilePhoto.count({ where: { verifiedAt: { not: null } } })).toBe(0);
    await ctx.app.get(RetentionService).runAll(new Date(Date.now() + 2 * HOUR));
    expect(await ctx.prisma.photoCheck.count()).toBe(0);
  });

  it('deleting the account deletes a waiting selfie at once', async () => {
    const u = await makeUser(ctx);
    const { selfieKey } = await inReview(u);
    await ctx.http.delete('/v1/me').set(u.auth).expect(202);
    expect(await storage.get(selfieKey)).toBeNull();
    expect(await checks.queue()).toEqual([]);
  });

  it('the clean-up deletes late re-uploads, abandoned checks and selfies nobody reviewed', async () => {
    const [u, gone] = [await makeUser(ctx), await makeUser(ctx)];
    const { url, selfieKey } = await inReview(u);
    await send(gone);
    await ctx.http.put(url.pathname + url.search).set('Content-Type', 'image/jpeg').send(jpg).expect(200); // the link still works
    const uploads = (await ctx.prisma.photoCheck.findMany()).map((r) => r.uploadKey!);
    const retention = ctx.app.get(RetentionService);
    await retention.runAll(new Date(Date.now() + 2 * HOUR));
    for (const k of uploads) expect(await storage.get(k)).toBeNull();
    expect((await status(gone)).status).toBe('none');
    expect((await status(u)).status).toBe('in_review');
    await retention.runAll(new Date(Date.now() + 7 * 24 * HOUR));
    expect(await storage.get(selfieKey)).toBeNull();
    expect((await status(u)).status).toBe('expired');
  });

  it('keeps a file on the list when storage is down, and deletes it later', async () => {
    const u = await makeUser(ctx);
    const { id, selfieKey } = await inReview(u);
    const spy = jest.spyOn(storage, 'delete').mockRejectedValueOnce(new Error('down'));
    await checks.decide(STAFF, id, { decision: 'reject', reason: 'unclear' });
    spy.mockRestore();
    expect((await ctx.prisma.photoCheck.findUniqueOrThrow({ where: { id } })).selfieKey).toBe(selfieKey);
    expect(await checks.cleanUp()).toBe(1);
    expect(await storage.get(selfieKey)).toBeNull();
  });

  it('others never see the check itself, and the export contains it', async () => {
    const u = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    const viewer = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    await inReview(u);
    const page = await ctx.http.get('/v1/discover/candidates').set(viewer.auth).expect(200);
    expect(JSON.stringify(page.body)).not.toMatch(/selfie|photoCheck|verifiedAt|in_review/i);
    await ctx.http.post('/v1/me/export').set(u.auth).expect(202);
    await ctx.app.get(ExportService).processPending();
    const x = new URL((await ctx.http.get('/v1/me/export').set(u.auth)).body.downloadUrl);
    const file = await ctx.http.get(x.pathname + x.search).expect(200);
    expect(file.body.photoChecks).toHaveLength(1);
    expect(file.body.photoChecks[0].selfieJpegBase64.length).toBeGreaterThan(100);
  });

  it('the test reviewer approves waiting checks', async () => {
    const u = await makeUser(ctx);
    await inReview(u);
    expect(await checks.approveForTesting()).toBe(0);
    expect(await checks.approveForTesting(-1000)).toBe(1);
    expect((await status(u)).status).toBe('verified');
  });
});
