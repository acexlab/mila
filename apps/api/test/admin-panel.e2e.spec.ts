import { newId } from '../src/common/ids';
import { ExportService } from '../src/modules/account/export.service';
import { StorageService } from '../src/infra/storage.service';
import { createApp, login, makeUser, resetDb, type Ctx } from './helpers';
import { makeStaff, signInFirstTime, STAFF_HEADER as H } from './staff-helper';

const DAY = 86400_000;
type Row = { username: string; id: string; status: string; role: string };

describe('admin panel', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    ctx = await createApp();
  });
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));

  describe('staff accounts', () => {
    it('are only for super admins', async () => {
      const admin = await makeStaff(ctx, 'admin');
      const other = await makeStaff(ctx, 'moderator');
      await ctx.http.get('/v1/admin/staff').set(admin.auth).expect(403);
      await ctx.http.post('/v1/admin/staff').set(admin.auth).send({ username: 'friend', role: 'super_admin', code: await admin.code() }).expect(403);
      await ctx.http.post(`/v1/admin/staff/${other.id}`).set(admin.auth).send({ action: 'disable', code: await admin.code() }).expect(403);
      expect(await ctx.prisma.staffAccount.count()).toBe(2);
    });

    it('a super admin can do everything an admin can', async () => {
      const boss = await makeStaff(ctx, 'super_admin');
      const me = await ctx.http.get('/v1/admin/session').set(boss.auth).expect(200);
      expect(me.body).toEqual({ username: 'super-admin', role: 'super_admin' });
      await ctx.http.get('/v1/admin/config').set(boss.auth).expect(200);
      const u = await makeUser(ctx);
      await ctx.http.post(`/v1/admin/users/${u.userId}/actions`).set(boss.auth).send({ action: 'ban', reason: 'scam account' }).expect(200);
      await ctx.http.post(`/v1/admin/users/${u.userId}/actions`).set(boss.auth).send({ action: 'unban', reason: 'mistake' }).expect(200);
    });

    it('adds someone with a temporary password shown once, and they choose their own', async () => {
      const boss = await makeStaff(ctx, 'super_admin');
      const r = await ctx.http.post('/v1/admin/staff').set(boss.auth).send({ username: 'Meera', role: 'moderator', code: await boss.code() }).expect(201);
      expect(r.body).toEqual({ username: 'meera', password: expect.stringMatching(/^[\w-]{16,}$/) });
      const list = await ctx.http.get('/v1/admin/staff').set(boss.auth).expect(200);
      expect(list.body.items.find((s: Row) => s.username === 'meera')).toMatchObject({ role: 'moderator', status: 'invited', lastSignInAt: null, you: false });
      expect(list.body.items.find((s: Row) => s.username === 'super-admin')).toMatchObject({ status: 'active', you: true, lastSignInAt: expect.any(String) });
      expect(JSON.stringify(list.body)).not.toMatch(/hash|totp|password/i);

      const meera = await signInFirstTime(ctx, 'meera', r.body.password);
      await ctx.http.get('/v1/admin/reports').set(meera.auth).expect(200);
      await ctx.http.post('/v1/admin/staff').set(boss.auth).send({ username: 'meera', role: 'moderator', code: await boss.code() }).expect(409);
      const log = await ctx.prisma.auditEvent.findFirstOrThrow({ where: { action: 'admin.staff_created', actorId: boss.id } });
      expect(log.meta).toEqual({ username: 'meera', role: 'moderator' });
      expect(JSON.stringify(await ctx.prisma.auditEvent.findMany(), (_k, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain(r.body.password);
    });

    it('every change needs a fresh authenticator code, and guessing is stopped', async () => {
      const boss = await makeStaff(ctx, 'super_admin');
      const add = (code: string) => ctx.http.post('/v1/admin/staff').set(boss.auth).send({ username: 'friend', role: 'admin', code });
      const used = await boss.code();
      await add(used).expect(201);
      await ctx.http.post('/v1/admin/staff').set(boss.auth).send({ username: 'friend2', role: 'admin', code: used }).expect(400);
      for (let i = 0; i < 4; i++) await add('000000').expect(400);
      await add(await boss.code()).expect(429);
      expect(await ctx.prisma.staffAccount.count()).toBe(2);
    });

    it('changes a role, switches someone off and lets them back in, signing them out each time', async () => {
      const boss = await makeStaff(ctx, 'super_admin');
      const mod = await makeStaff(ctx, 'moderator');
      const change = async (b: object, status = 200) => ctx.http.post(`/v1/admin/staff/${mod.id}`).set(boss.auth).send({ ...b, code: await boss.code() }).expect(status);
      await change({ action: 'role', role: 'admin' });
      await ctx.http.get('/v1/admin/session').set(mod.auth).expect(401);
      expect(await ctx.prisma.staffAccount.findUnique({ where: { id: mod.id } })).toMatchObject({ role: 'admin' });
      expect(await ctx.prisma.auditEvent.findFirst({ where: { action: 'admin.staff_role_changed', actorId: boss.id } })).toMatchObject({ meta: { username: 'moderator', from: 'moderator', to: 'admin' } });

      await change({ action: 'disable' });
      await ctx.http.post('/v1/admin/login').set(H).send({ username: 'moderator', password: 'my-own-long-password', code: await mod.code() }).expect(401);
      const back = await change({ action: 'reset' });
      const again = await signInFirstTime(ctx, 'moderator', back.body.password);
      await ctx.http.get('/v1/admin/config').set(again.auth).expect(200);
    });

    it('nobody can change their own account, so one super admin always stays', async () => {
      const boss = await makeStaff(ctx, 'super_admin');
      const second = await makeStaff(ctx, 'super_admin', 'second');
      for (const b of [{ action: 'disable' }, { action: 'role', role: 'moderator' }, { action: 'reset' }]) {
        await ctx.http.post(`/v1/admin/staff/${boss.id}`).set(boss.auth).send({ ...b, code: await boss.code() }).expect(409);
      }
      // Both switch each other off at the same moment.
      const codes = [await boss.code(), await second.code()];
      const r = await Promise.all([
        ctx.http.post(`/v1/admin/staff/${second.id}`).set(boss.auth).send({ action: 'disable', code: codes[0] }),
        ctx.http.post(`/v1/admin/staff/${boss.id}`).set(second.auth).send({ action: 'disable', code: codes[1] }),
      ]);
      expect(r.filter((x) => x.status === 200)).toHaveLength(1);
      expect(await ctx.prisma.staffAccount.count({ where: { role: 'super_admin', disabledAt: null } })).toBe(1);
    });
  });

  describe('all users', () => {
    const list = async (auth: object, query = '') => (await ctx.http.get(`/v1/admin/users${query}`).set(auth as never).expect(200)).body;
    const names = (b: { items: { firstName: string | null }[] }) => b.items.map((x) => x.firstName);

    it('lists newest first, searches by name and filters, for admins only, without phone numbers', async () => {
      const mod = await makeStaff(ctx, 'moderator');
      await ctx.http.get('/v1/admin/users').set(mod.auth).expect(403);
      const admin = await makeStaff(ctx, 'admin');
      const asha = await makeUser(ctx, { name: 'Asha', city: 'Kochi' });
      const binu = await makeUser(ctx, { name: 'Binu', city: 'Kozhikode' });
      await makeUser(ctx, { name: 'Ashwin_1', city: 'Kozhikode' });
      const half = await login(ctx); // never finished the profile
      await ctx.prisma.user.update({ where: { id: binu.userId }, data: { status: 'banned' } });
      await ctx.prisma.user.update({ where: { id: asha.userId }, data: { liveRestricted: true } });

      const all = await list(admin.auth);
      expect(names(all)).toEqual([null, 'Ashwin_1', 'Binu', 'Asha']);
      expect(all.total).toBe(4);
      expect(all.items[3]).toEqual({
        userId: asha.userId, firstName: 'Asha', age: 26, city: 'Kochi', status: 'active', liveRestricted: true, finished: true,
        createdAt: expect.any(String), lastActiveAt: expect.any(String), premium: { state: 'never', plan: null, endsAt: null },
      });
      expect(JSON.stringify(all)).not.toContain(asha.phone.slice(3));

      expect(names(await list(admin.auth, '?q=ash'))).toEqual(['Ashwin_1', 'Asha']);
      expect(names(await list(admin.auth, '?q=_'))).toEqual([]); // not a wildcard
      expect(names(await list(admin.auth, '?status=banned'))).toEqual(['Binu']);
      expect(names(await list(admin.auth, '?status=limited'))).toEqual(['Asha']);
      expect((await list(admin.auth, '?status=unfinished')).items[0].userId).toBe(half.userId);
      const { cityId } = await ctx.prisma.profile.findUniqueOrThrow({ where: { userId: binu.userId } });
      expect(names(await list(admin.auth, `?city=${cityId}&q=ash`))).toEqual(['Ashwin_1']);
      const cities = (await ctx.http.get('/v1/admin/cities').set(admin.auth).expect(200)).body;
      expect(cities).toContainEqual({ id: cityId, name: 'Kozhikode' });
      await ctx.http.get('/v1/admin/users?status=nonsense').set(admin.auth).expect(400);
    });

    it('records the search without the name that was typed', async () => {
      const admin = await makeStaff(ctx, 'admin');
      await list(admin.auth, '?q=Asha&status=banned');
      const e = await ctx.prisma.auditEvent.findFirstOrThrow({ where: { action: 'admin.users_listed', actorId: admin.id } });
      expect(e.meta).toEqual({ name: true, status: 'banned' });
    });

    it('goes on to the next page without gaps', async () => {
      const admin = await makeStaff(ctx, 'admin');
      await ctx.prisma.user.createMany({ data: Array.from({ length: 120 }, (_, i) => ({ id: newId(), phoneHash: `h${i}`, phoneEnc: 'purged', phoneKeyVersion: 1, createdAt: new Date(Date.now() - Math.floor(i / 7) * 1000) })) });
      const seen: string[] = [];
      let cursor: string | null = '';
      while (cursor !== null) {
        const p: { items: { userId: string }[]; nextCursor: string | null } = await list(admin.auth, cursor ? `?cursor=${cursor}` : '');
        seen.push(...p.items.map((x) => x.userId));
        cursor = p.nextCursor;
      }
      expect(seen).toHaveLength(120);
      expect(new Set(seen).size).toBe(120);
    });
  });

  describe('premium', () => {
    const give = (auth: object, userId: string, b: object = {}) =>
      ctx.http.post(`/v1/admin/users/${userId}/premium`).set(auth as never).send({ id: newId(), plan: 'premium', days: 30, reason: 'beta member', ...b });
    const list = async (auth: object, premium: string) => (await ctx.http.get(`/v1/admin/users?premium=${premium}`).set(auth as never).expect(200)).body.items;

    it('is kept from moderators', async () => {
      const mod = await makeStaff(ctx, 'moderator');
      const u = await makeUser(ctx);
      await ctx.http.get(`/v1/admin/users/${u.userId}/premium`).set(mod.auth).expect(403);
      await give(mod.auth, u.userId).expect(403);
      await ctx.http.post(`/v1/admin/users/${u.userId}/premium/cancel`).set(mod.auth).send({ reason: 'did not pay' }).expect(403);
      await ctx.http.get('/v1/admin/stats').set(mod.auth).expect(403);
    });

    it('records a payment, adds more time after the time that is left, and cancels at once', async () => {
      const admin = await makeStaff(ctx, 'admin');
      const u = await makeUser(ctx, { name: 'Asha' });
      await give(admin.auth, u.userId, { paid: { rupees: 299, reference: 'UPI 4411' } }).expect(200);
      await give(admin.auth, u.userId, { days: 7 }).expect(200);
      const view = () => ctx.http.get(`/v1/admin/users/${u.userId}/premium`).set(admin.auth).expect(200);
      const a = (await view()).body;
      expect(a.state).toBe('active');
      expect(Math.round((Date.parse(a.endsAt) - Date.now()) / DAY)).toBe(37);
      expect(a.history).toEqual([
        expect.objectContaining({ kind: 'free', days: 7, rupees: null, by: 'admin', note: 'beta member' }),
        expect.objectContaining({ kind: 'paid', days: 30, rupees: 299, reference: 'UPI 4411' }),
      ]);

      await ctx.http.post(`/v1/admin/users/${u.userId}/premium/cancel`).set(admin.auth).send({ reason: 'did not pay' }).expect(200);
      const b = (await view()).body;
      expect(b).toMatchObject({ state: 'cancelled' });
      expect(b.history[0]).toMatchObject({ kind: 'cancelled', days: null, note: 'did not pay' });
      await ctx.http.post(`/v1/admin/users/${u.userId}/premium/cancel`).set(admin.auth).send({ reason: 'did not pay' }).expect(409);
      const actions = await ctx.prisma.auditEvent.findMany({ where: { targetId: u.userId, action: { startsWith: 'admin.premium' } }, orderBy: { id: 'asc' } });
      expect(actions.map((x) => x.action)).toEqual(['admin.premium_given', 'admin.premium_given', 'admin.premium_cancelled']);

      await give(admin.auth, u.userId, { days: 10 }).expect(200);
      const c = (await view()).body;
      expect(c.state).toBe('active');
      expect(Math.round((Date.parse(c.endsAt) - Date.now()) / DAY)).toBe(10); // cancelled time does not come back
    });

    it('counts a double tap and a payment reference once', async () => {
      const admin = await makeStaff(ctx, 'admin');
      const [u, v] = [await makeUser(ctx), await makeUser(ctx)];
      const id = newId();
      const r = await Promise.all([give(admin.auth, u.userId, { id }), give(admin.auth, u.userId, { id })]);
      expect(r.map((x) => x.status)).toEqual([200, 200]);
      const m = await ctx.prisma.membership.findUniqueOrThrow({ where: { userId: u.userId } });
      expect(Math.round((m.endsAt.getTime() - Date.now()) / DAY)).toBe(30);
      const paid = { paid: { rupees: 299, reference: 'UPI 77' } };
      await give(admin.auth, u.userId, paid).expect(200);
      await give(admin.auth, v.userId, { paid: { rupees: 299, reference: 'upi 77' } }).expect(409);
      expect(await ctx.prisma.membership.findUnique({ where: { userId: v.userId } })).toBeNull();
    });

    it('does not give premium to banned or deleted people, or for odd amounts', async () => {
      const admin = await makeStaff(ctx, 'admin');
      const u = await makeUser(ctx);
      await give(admin.auth, u.userId, { days: 0 }).expect(400);
      await give(admin.auth, u.userId, { days: 367 }).expect(400);
      await give(admin.auth, u.userId, { paid: { rupees: 0, reference: 'x1' } }).expect(400);
      await give(admin.auth, u.userId, { paid: { rupees: 10, reference: '' } }).expect(400);
      await ctx.prisma.user.update({ where: { id: u.userId }, data: { status: 'banned' } });
      await give(admin.auth, u.userId).expect(409);
      await give(admin.auth, newId()).expect(404);
    });

    it('shows who has it, whose time is nearly over, who lapsed and who never had it', async () => {
      const admin = await makeStaff(ctx, 'admin');
      const [a, b, c, d] = [await makeUser(ctx, { name: 'Now' }), await makeUser(ctx, { name: 'Soon' }), await makeUser(ctx, { name: 'Over' }), await makeUser(ctx, { name: 'Never' })];
      for (const u of [a, b, c]) await give(admin.auth, u.userId, { paid: { rupees: 100, reference: `r-${u.userId}` } }).expect(200);
      const ends = (userId: string, days: number) => ctx.prisma.membership.update({ where: { userId }, data: { endsAt: new Date(Date.now() + days * DAY) } });
      await ends(b.userId, 3);
      await ends(c.userId, -2);
      const names = async (p: string) => (await list(admin.auth, p)).map((x: { firstName: string }) => x.firstName);
      expect(await names('active')).toEqual(['Soon', 'Now']);
      expect(await names('ending')).toEqual(['Soon']);
      expect(await names('ended')).toEqual(['Over']);
      expect(await names('never')).toEqual(['Never']);
      expect((await list(admin.auth, 'ended'))[0].premium.state).toBe('ended');
      const s = (await ctx.http.get('/v1/admin/stats').set(admin.auth).expect(200)).body;
      expect(s.premium).toEqual({ active: 2, super: 0, ending: 1, ended: 1, rupeesThisMonth: 300 });
      expect(d.userId).toBeTruthy();
    });

    it('is in the copy of their data a person can ask for', async () => {
      const admin = await makeStaff(ctx, 'admin');
      const u = await makeUser(ctx);
      await give(admin.auth, u.userId, { paid: { rupees: 299, reference: 'UPI 9' }, reason: 'internal remark' }).expect(200);
      const exports = ctx.app.get(ExportService);
      await exports.request(u.userId);
      await exports.processPending();
      const x = await ctx.prisma.dataExport.findFirstOrThrow({ where: { userId: u.userId } });
      const file = (await ctx.app.get(StorageService).get(x.storageKey!))!.toString();
      expect(JSON.parse(file).premium).toMatchObject({ endsAt: expect.any(String), history: [{ kind: 'paid', days: 30, rupees: 299, reference: 'UPI 9' }] });
      expect(file).not.toContain('internal remark');
    });
  });

  it('counts people and use', async () => {
    const admin = await makeStaff(ctx, 'admin');
    const [a, b] = [await makeUser(ctx), await makeUser(ctx)];
    const old = await makeUser(ctx);
    await login(ctx);
    const long = new Date(Date.now() - 40 * DAY);
    await ctx.prisma.user.update({ where: { id: old.userId }, data: { createdAt: long, lastActiveAt: long } });
    await ctx.prisma.user.update({ where: { id: b.userId }, data: { status: 'banned' } });
    const [userLo, userHi] = [a.userId, old.userId].sort() as [string, string];
    await ctx.prisma.match.create({ data: { id: newId(), userLo, userHi, source: 'swipe' } });
    const s = (await ctx.http.get('/v1/admin/stats').set(admin.auth).expect(200)).body;
    expect(s.people).toEqual({ total: 4, finished: 3, newToday: expect.any(Number), newThisWeek: 3, activeToday: expect.any(Number), activeThisWeek: expect.any(Number), restricted: 0, banned: 1 });
    expect(s.people.activeThisWeek).toBeGreaterThanOrEqual(2);
    expect(s.week).toEqual({ matches: 1, audio: 0, chats: 0 });
  });
});
