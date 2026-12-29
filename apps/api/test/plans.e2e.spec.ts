import { APP_CONFIG_DEFAULTS, RELIGION_CONSENT_VERSION as V } from '@mila/shared';
import { newId } from '../src/common/ids';
import { UsageService } from '../src/infra/usage.service';
import { ExportService } from '../src/modules/account/export.service';
import { RetentionService } from '../src/modules/jobs/retention.service';
import { MatcherService } from '../src/modules/live/matcher.service';
import { StorageService } from '../src/infra/storage.service';
import { createApp, makeUser, resetDb, type Ctx, type UserSpec } from './helpers';
import { makeStaff } from './staff-helper';

const DAY = 86400_000;
type U = { userId: string; auth: Record<string, string> };

describe('Free, Premium and Super Premium', () => {
  let ctx: Ctx;
  beforeAll(async () => (ctx = await createApp()));
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));
  const man = (s: UserSpec = {}) => makeUser(ctx, { gender: 'man', show: ['woman'], ...s });
  const woman = (s: UserSpec = {}) => makeUser(ctx, { gender: 'woman', show: ['man'], ...s });
  const seen = async (u: U) => (await ctx.http.get('/v1/discover/candidates').set(u.auth).expect(200)).body.profiles.map((p: { firstName: string }) => p.firstName).sort();
  const me = async (u: U) => (await ctx.http.get('/v1/me').set(u.auth).expect(200)).body;
  const filter = (u: U, b: object) => ctx.http.patch('/v1/me/preferences').set(u.auth).send(b);
  const believes = (u: U, religion: string) => ctx.http.put('/v1/me/religion').set(u.auth).send({ consentVersion: V, religion });
  const stop = (u: U) => ctx.prisma.membership.update({ where: { userId: u.userId }, data: { endsAt: new Date(Date.now() - 1000), superEndsAt: null } });
  const cityId = async (name: string) => (await ctx.prisma.city.findUniqueOrThrow({ where: { name } })).id;

  describe('calls a day', () => {
    it('is 2, 10 and 30, and staff can change each number', async () => {
      const usage = ctx.app.get(UsageService);
      const users = [await man(), await man({ plan: 'premium' }), await man({ plan: 'super_premium' })];
      for (const [i, n] of [2, 10, 30].entries()) {
        const u = users[i]!;
        expect((await me(u)).limits).toMatchObject({ audio: { used: 0, limit: n }, chats: { limit: 10 }, swipes: { limit: 20 } });
        const tries = await Promise.allSettled(Array.from({ length: n + 3 }, () => ctx.prisma.$transaction((tx) => usage.consume(tx, u.userId, 'audio'), { maxWait: 20_000, timeout: 20_000 })));
        expect(tries.filter((t) => t.status === 'fulfilled')).toHaveLength(n);
        expect((await ctx.http.post('/v1/live/audio/join').set(u.auth).expect(429)).body.error.code).toBe('QUOTA_EXCEEDED');
        await ctx.http.post('/v1/live/chat/join').set(u.auth).expect(200);
      }
      expect(Object.keys(APP_CONFIG_DEFAULTS)).toEqual(expect.arrayContaining(['audio_per_day', 'audio_per_day_premium', 'audio_per_day_super']));
      await ctx.prisma.appConfig.update({ where: { key: 'audio_per_day_premium' }, data: { value: 12 } });
      ctx.config.invalidate();
      expect((await me(users[1]!)).limits.audio).toEqual({ used: 10, limit: 12 });
    });

    it('goes back to the free number when the time is over', async () => {
      const u = await man({ plan: 'super_premium' });
      expect((await me(u)).plan).toEqual({ current: 'super_premium', endsAt: expect.any(String), superEndsAt: expect.any(String), callsPerDay: { free: 2, premium: 10, super_premium: 30 } });
      await stop(u);
      const after = await me(u);
      expect(after.plan.current).toBe('free');
      expect(after.limits.audio.limit).toBe(2);
    });
  });

  describe('filters', () => {
    it('refuses a filter the plan does not include, and always allows clearing one', async () => {
      const [free, premium, best] = [await man(), await man({ plan: 'premium' }), await man({ plan: 'super_premium' })];
      const kochi = await cityId('Kochi');
      for (const b of [{ cityIds: [kochi] }, { intents: ['long_term'] }, { interestIds: [1] }, { verifiedOnly: true }]) {
        expect((await filter(free, b).expect(403)).body.error).toMatchObject({ code: 'NOT_ELIGIBLE', reason: 'PLAN_REQUIRED' });
        await filter(premium, b).expect(200);
      }
      for (const b of [{ religions: ['hindu'] }, { sameAnswers: ['sunday'] }]) {
        await filter(free, b).expect(403);
        await filter(premium, b).expect(403);
        await filter(best, b).expect(200);
      }
      await filter(free, { ageMin: 21, ageMax: 40, showGenders: ['woman'], cityIds: [], verifiedOnly: false }).expect(200);
      await filter(best, { religions: ['nonsense'] }).expect(400);
      await filter(best, { sameAnswers: ['faith'] }).expect(400); // a private question
      await filter(best, { interestIds: [999_999] }).expect(400);
      expect((await me(best)).preferences).toMatchObject({ religions: ['hindu'], sameAnswers: ['sunday'] });
    });

    it('premium: city, looking for, interests and the blue check', async () => {
      const u = await man({ plan: 'premium' });
      await woman({ name: 'Match', city: 'Kochi', interests: ['music', 'dance', 'cooking'] });
      const w = await woman({ name: 'Other', city: 'Thrissur', intent: 'friendship_first', interests: ['trekking', 'cinema', 'football'] });
      const id = async (slug: string) => (await ctx.prisma.interest.findUniqueOrThrow({ where: { slug } })).id;
      expect(await seen(u)).toEqual(['Match', 'Other']);
      const off = { cityIds: [], intents: [], interestIds: [], verifiedOnly: false };
      for (const b of [{ cityIds: [await cityId('Kochi')] }, { intents: ['long_term'] }, { interestIds: [await id('music'), await id('yoga')] }]) {
        await filter(u, { ...off, ...b }).expect(200);
        expect(await seen(u)).toEqual(['Match']);
      }
      await ctx.prisma.profilePhoto.updateMany({ where: { userId: w.userId }, data: { verifiedAt: new Date() } });
      await filter(u, { ...off, verifiedOnly: true }).expect(200);
      expect(await seen(u)).toEqual(['Other']);
      await stop(u);
      expect(await seen(u)).toEqual(['Match', 'Other']); // kept, but not used
      expect((await me(u)).preferences.verifiedOnly).toBe(true);
    });

    it('super premium: religion, only of people who agreed to it', async () => {
      const u = await man({ plan: 'super_premium' });
      const [a, b] = [await woman({ name: 'Asha' }), await woman({ name: 'Beena' })];
      await woman({ name: 'Silent' });
      await believes(a, 'christian').expect(200);
      await believes(b, 'hindu').expect(200);
      await filter(u, { religions: ['christian', 'muslim'] }).expect(200);
      expect(await seen(u)).toEqual(['Asha']);
      // Filters work both ways, like age and gender: people he filters out don't meet him.
      expect(await seen(b)).toEqual([]);
      expect(JSON.stringify((await ctx.http.get('/v1/discover/candidates').set(u.auth)).body)).not.toMatch(/christian/i);
      await ctx.http.delete('/v1/me/religion').set(a.auth).expect(200);
      expect(await seen(u)).toEqual([]);
    });

    it('super premium: people who gave the same sign-up answer', async () => {
      const u = await man({ plan: 'super_premium', answers: { sunday: 'home', laugh: 'dry' } });
      await woman({ name: 'Both', answers: { sunday: 'home', laugh: 'dry' } });
      await woman({ name: 'One', answers: { sunday: 'home', laugh: 'silly' } });
      await woman({ name: 'None' });
      await filter(u, { sameAnswers: ['sunday'] }).expect(200);
      expect(await seen(u)).toEqual(['Both', 'One']);
      await filter(u, { sameAnswers: ['sunday', 'laugh', 'payday'] }).expect(200); // payday: not answered, so it can't filter
      expect(await seen(u)).toEqual(['Both']);
    });

    it('Live uses the same filters in both directions, for as long as the plan lasts', async () => {
      const matcher = ctx.app.get(MatcherService);
      const u = await man({ plan: 'super_premium', answers: { sunday: 'home' } });
      const w = await woman({ answers: { sunday: 'drive' }, city: 'Thrissur' });
      const join = async () => {
        for (const x of [w, u]) await ctx.http.post('/v1/live/audio/join').set(x.auth).expect(200);
      };
      const off = { cityIds: [], religions: [], sameAnswers: [], verifiedOnly: false, interestIds: [] };
      const yoga = (await ctx.prisma.interest.findUniqueOrThrow({ where: { slug: 'yoga' } })).id;
      for (const b of [{ religions: ['hindu'] }, { sameAnswers: ['sunday'] }, { verifiedOnly: true }, { interestIds: [yoga] }, { cityIds: [await cityId('Kochi')] }]) {
        await filter(u, { ...off, ...b }).expect(200);
        await join();
        expect(await matcher.tick('audio', 1, Date.now() + 25_000)).toBe(0); // a filter someone chose does not wear off
      }
      await stop(u);
      await join();
      expect(await matcher.tick('audio', 1)).toBe(1);
    });
  });

  describe('religion', () => {
    it('needs its own consent, is only for the owner, and goes when the consent goes', async () => {
      const u = await woman();
      await ctx.http.put('/v1/me/religion').set(u.auth).send({ religion: 'hindu' }).expect(400);
      await ctx.http.put('/v1/me/religion').set(u.auth).send({ consentVersion: 'old', religion: 'hindu' }).expect(400);
      await believes(u, 'nonsense').expect(400);
      expect((await believes(u, 'hindu').expect(200)).body.religion).toBe('hindu');
      expect((await ctx.http.get('/v1/me/match-answers').set(u.auth)).body.religion).toBe('hindu');
      const x = ctx.app.get(ExportService);
      await x.request(u.userId);
      await x.processPending();
      const file = await ctx.prisma.dataExport.findFirstOrThrow({ where: { userId: u.userId } });
      expect(JSON.parse((await ctx.app.get(StorageService).get(file.storageKey!))!.toString()).religion).toMatchObject({ answer: 'Hindu', consentVersion: V });
      expect((await ctx.http.delete('/v1/me/religion').set(u.auth).expect(200)).body.religion).toBeNull();
      expect(await ctx.prisma.religionAnswer.count()).toBe(0);
      const log = await ctx.prisma.auditEvent.findMany({ where: { targetId: u.userId, action: { startsWith: 'religion.' } }, orderBy: { id: 'asc' } });
      expect(log.map((e) => e.action)).toEqual(['religion.consent_given', 'religion.consent_withdrawn']);
      expect(JSON.stringify(log.map((e) => e.meta))).not.toMatch(/hindu/i);
    });

    it('is erased with a deleted account', async () => {
      const u = await woman();
      await believes(u, 'jain').expect(200);
      await ctx.prisma.user.update({ where: { id: u.userId }, data: { status: 'deleted', deletedAt: new Date(Date.now() - 40 * DAY) } });
      await ctx.app.get(RetentionService).purgeDeleted(new Date());
      expect(await ctx.prisma.religionAnswer.count()).toBe(0);
    });
  });

  describe('staff', () => {
    const left = (iso: string) => Math.round((Date.parse(iso) - Date.now()) / DAY);

    it('give either plan; super premium runs first and no premium day is lost', async () => {
      const admin = await makeStaff(ctx, 'admin');
      const u = await man({ name: 'Nikhil' });
      const give = (plan: string | undefined, days: number, status = 200) =>
        ctx.http.post(`/v1/admin/users/${u.userId}/premium`).set(admin.auth).send({ id: newId(), plan, days, reason: 'beta member' }).expect(status);
      const view = async () => (await ctx.http.get(`/v1/admin/users/${u.userId}/premium`).set(admin.auth).expect(200)).body;
      await give(undefined, 10, 400);
      await give('premium', 10);
      expect(await view()).toMatchObject({ state: 'active', plan: 'premium', superEndsAt: null });
      expect((await me(u)).plan.current).toBe('premium');
      await give('super_premium', 30);
      let v = await view();
      expect(v).toMatchObject({ state: 'active', plan: 'super_premium', history: [{ plan: 'super_premium', days: 30 }, { plan: 'premium', days: 10 }] });
      expect([left(v.superEndsAt), left(v.endsAt)]).toEqual([30, 40]);
      await give('premium', 5);
      v = await view();
      expect([left(v.superEndsAt), left(v.endsAt)]).toEqual([30, 45]);
      expect((await me(u)).plan.current).toBe('super_premium');

      const rows = async (f: string) => (await ctx.http.get(`/v1/admin/users?premium=${f}`).set(admin.auth).expect(200)).body.items;
      expect((await rows('super'))[0].premium).toEqual({ state: 'active', plan: 'super_premium', endsAt: v.endsAt });
      expect((await ctx.http.get('/v1/admin/stats').set(admin.auth)).body.premium).toMatchObject({ active: 1, super: 1 });
      expect(await ctx.prisma.auditEvent.findFirst({ where: { action: 'admin.premium_given' }, orderBy: { id: 'desc' } })).toMatchObject({ meta: { plan: 'premium', days: 5 } });

      await ctx.http.post(`/v1/admin/users/${u.userId}/premium/cancel`).set(admin.auth).send({ reason: 'asked us to stop' }).expect(200);
      expect(await view()).toMatchObject({ state: 'cancelled', plan: null });
      expect((await me(u)).plan.current).toBe('free');
      expect(await rows('super')).toEqual([]);
    });
  });
});
