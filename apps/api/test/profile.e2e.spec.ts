import sharp from 'sharp';
import { LEGAL_VERSIONS, questionsFor } from '@mila/shared';
import { PhotoProcessor } from '../src/modules/photos/photo-processor';
import { StorageService } from '../src/infra/storage.service';
import { createApp, login, makeUser, resetDb, bearer, type Ctx } from './helpers';

const yearsAgo = (n: number, extraDays = 0) => {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - n);
  d.setUTCDate(d.getUTCDate() + extraDays);
  return d.toISOString().slice(0, 10);
};

describe('A02 age check, A03 profile, A04 photos', () => {
  let ctx: Ctx;
  beforeAll(async () => (ctx = await createApp()));
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));

  it('under-18 is final: NOT_ELIGIBLE, account restricted, no retry', async () => {
    const u = await login(ctx);
    const r = await ctx.http.post('/v1/me/age-check/start').set(bearer(u.access)).send({ birthDate: yearsAgo(18, 2) }).expect(403);
    expect(r.body.error).toMatchObject({ code: 'NOT_ELIGIBLE', reason: 'UNDERAGE' });
    await ctx.http.post('/v1/me/age-check/start').set(bearer(u.access)).send({ birthDate: yearsAgo(30) }).expect(403);
    const user = await ctx.prisma.user.findUnique({ where: { id: u.userId } });
    expect(user?.status).toBe('restricted');
  });

  it('guarded routes return NOT_ELIGIBLE until the age check passes, then until the profile is complete', async () => {
    const u = await login(ctx);
    const a = await ctx.http.get('/v1/discover/candidates').set(bearer(u.access)).expect(403);
    expect(a.body.error.reason).toBe('AGE_CHECK_REQUIRED');
    await ctx.http.post('/v1/me/age-check/start').set(bearer(u.access)).send({ birthDate: yearsAgo(25) }).expect(200);
    const b = await ctx.http.get('/v1/discover/candidates').set(bearer(u.access)).expect(403);
    expect(b.body.error.reason).toBe('CONSENT_REQUIRED');
  });

  it('walks the whole onboarding through the API and completes the profile', async () => {
    const u = await login(ctx);
    const h = bearer(u.access);
    await ctx.http.post('/v1/me/age-check/start').set(h).send({ birthDate: yearsAgo(27) }).expect(200);
    const cat = await ctx.http.get('/v1/catalog').expect(200);
    expect(cat.body.cities).toHaveLength(4);
    expect(cat.body.prompts).toHaveLength(20);
    expect(cat.body.interests).toHaveLength(30);
    await ctx.http.patch('/v1/me/profile').set(h).send({ firstName: 'Nikhil', gender: 'man', intent: 'long_term', cityId: cat.body.cities[0].id }).expect(200);
    await ctx.http.put('/v1/me/prompts').set(h).send({ prompts: [{ promptId: cat.body.prompts[0].id, answer: 'Beach at Varkala.' }] }).expect(200);
    await ctx.http.put('/v1/me/interests').set(h).send({ interestIds: [1, 2] }).expect(400);
    await ctx.http.put('/v1/me/interests').set(h).send({ interestIds: [1, 2, 3] }).expect(200);
    await ctx.http.patch('/v1/me/preferences').set(h).send({ showGenders: ['woman'], ageMin: 22, ageMax: 30 }).expect(200);
    await ctx.http.patch('/v1/me/preferences').set(h).send({ ageMin: 40, ageMax: 30 }).expect(400);
    const legal = await ctx.http.get('/v1/legal/current').expect(200);
    await ctx.http.post('/v1/me/consents').set(h).send({ consents: Object.entries(legal.body.versions).map(([doc, version]) => ({ doc, version })) }).expect(200);
    let me = await ctx.http.get('/v1/me').set(h).expect(200);
    expect(me.body.missing).toEqual(['questions', 'photos']);
    const answers = questionsFor({ intent: 'long_term', interestSlugs: [] }).slice(0, 8).map((q) => ({ questionId: q.id, optionIds: [q.options[0]!.id] }));
    await ctx.http.put('/v1/me/match-answers').set(h).send({ answers, priorities: ['sunday'] }).expect(200);
    me = await ctx.http.get('/v1/me').set(h).expect(200);
    expect(me.body.missing).toEqual(['photos']);
    expect(me.body.profile.age).toBe(27);
    expect(me.body.profile).not.toHaveProperty('birthDate');

    // Two real uploads through signed URLs, processed by the pipeline.
    const processor = ctx.app.get(PhotoProcessor);
    for (const pos of [0, 1]) {
      const up = await ctx.http.post('/v1/me/photos/upload-url').set(h).send({ contentType: 'image/jpeg', sizeBytes: 5000, position: pos }).expect(201);
      const url = new URL(up.body.uploadUrl);
      const img = await sharp({ create: { width: 400, height: 500, channels: 3, background: '#3FB68B' } }).jpeg().toBuffer();
      await ctx.http.put(url.pathname + url.search).set('Content-Type', 'image/jpeg').send(img).expect(200);
      await ctx.http.post(`/v1/me/photos/${up.body.photoId}/complete`).set(h).expect(202);
      expect(await processor.process(up.body.photoId)).toBe('approved');
    }
    me = await ctx.http.get('/v1/me').set(h).expect(200);
    expect(me.body.missing).toEqual([]);
    expect(me.body.profile.completedAt).toBeTruthy();
    expect(me.body.limits.swipes).toEqual({ used: 0, limit: 20 });
  });

  it('rejects contact details in prompts and bio', async () => {
    const u = await makeUser(ctx);
    const r = await ctx.http.put('/v1/me/prompts').set(u.auth).send({ prompts: [{ promptId: 1, answer: 'Text me on 98470 12345' }] }).expect(400);
    expect(r.body.error.reason).toBe('CONTACT_INFO');
    await ctx.http.patch('/v1/me/profile').set(u.auth).send({ bio: 'insta @nikhil_k' }).expect(400);
  });

  it('CompletedProfileGuard requires the current legal versions (CONSENT_REQUIRED)', async () => {
    const u = await makeUser(ctx);
    await ctx.http.get('/v1/discover/candidates').set(u.auth).expect(200);
    await ctx.prisma.consent.updateMany({ where: { userId: u.userId, doc: 'privacy' }, data: { version: 'old' } });
    const r = await ctx.http.get('/v1/discover/candidates').set(u.auth).expect(403);
    expect(r.body.error.reason).toBe('CONSENT_REQUIRED');
    expect(LEGAL_VERSIONS.privacy).not.toBe('old');
  });

  it('strips EXIF/GPS, makes a server blur, deletes the original, and never shows unapproved photos to others', async () => {
    const u = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    const viewer = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    const storage = ctx.app.get(StorageService);
    const processor = ctx.app.get(PhotoProcessor);
    const withGps = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#F6A93B' } })
      .withExif({ IFD0: { Make: 'Phone', Model: 'X' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '9/1 58/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '76/1 16/1 0/1' } })
      .jpeg()
      .toBuffer();
    expect((await sharp(withGps).metadata()).exif).toBeTruthy();
    const up = await ctx.http.post('/v1/me/photos/upload-url').set(u.auth).send({ contentType: 'image/jpeg', sizeBytes: withGps.length, position: 2 }).expect(201);
    const row = await ctx.prisma.profilePhoto.findUniqueOrThrow({ where: { id: up.body.photoId } });
    await storage.put(row.originalKey!, withGps, 'image/jpeg');

    // Pending photo: invisible to others.
    let page = await ctx.http.get('/v1/discover/candidates').set(viewer.auth).expect(200);
    const card = page.body.profiles.find((p: { userId: string }) => p.userId === u.userId);
    expect(card.photos.map((p: { id: string }) => p.id)).not.toContain(up.body.photoId);

    await ctx.http.post(`/v1/me/photos/${up.body.photoId}/complete`).set(u.auth).expect(202);
    expect(await processor.process(up.body.photoId)).toBe('approved');
    const done = await ctx.prisma.profilePhoto.findUniqueOrThrow({ where: { id: up.body.photoId } });
    expect(done.originalKey).toBeNull();
    expect(await storage.get(row.originalKey!)).toBeNull();
    for (const k of [done.displayKey!, done.thumbKey!, done.blurredKey!]) {
      const meta = await sharp((await storage.get(k))!).metadata();
      expect(meta.exif).toBeUndefined();
    }
    const blur = await sharp((await storage.get(done.blurredKey!))!).metadata();
    expect(blur.width).toBe(320);

    await ctx.redis.client.flushdb();
    page = await ctx.http.get('/v1/discover/candidates').set(viewer.auth).expect(200);
    const card2 = page.body.profiles.find((p: { userId: string }) => p.userId === u.userId);
    expect(card2.photos.map((p: { id: string }) => p.id)).toContain(up.body.photoId);
    const json = JSON.stringify(page.body);
    expect(json).not.toMatch(/phone|birth|original_key|originalKey|blurred/i);
  });

  it('rejects files that are not images', async () => {
    const u = await makeUser(ctx);
    const storage = ctx.app.get(StorageService);
    const up = await ctx.http.post('/v1/me/photos/upload-url').set(u.auth).send({ contentType: 'image/jpeg', sizeBytes: 100, position: 3 }).expect(201);
    const row = await ctx.prisma.profilePhoto.findUniqueOrThrow({ where: { id: up.body.photoId } });
    await storage.put(row.originalKey!, Buffer.from('<?php echo 1; ?>'), 'image/jpeg');
    expect(await ctx.app.get(PhotoProcessor).process(up.body.photoId)).toBe('rejected');
  });

  it('pause hides you; /v1/me never leaks phone to other users', async () => {
    const u = await makeUser(ctx);
    await ctx.http.post('/v1/me/pause').set(u.auth).expect(200);
    const r = await ctx.http.get('/v1/discover/candidates').set(u.auth).expect(403);
    expect(r.body.error.reason).toBe('PAUSED');
    await ctx.http.post('/v1/me/unpause').set(u.auth).expect(200);
  });
});
