import { LEGAL_DOCS } from '@mila/shared';
import { assertLegalReady, ENV, loadEnv, type Env } from '../src/config/env';
import { newId } from '../src/common/ids';
import { RetentionService } from '../src/modules/jobs/retention.service';
import { createApp, makeUser, resetDb, type Ctx } from './helpers';

describe('S05 legal and store compliance', () => {
  let ctx: Ctx;
  let env: Env;
  beforeAll(async () => {
    ctx = await createApp();
    env = ctx.app.get<Env>(ENV);
  });
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));
  afterEach(() => Object.assign(env, { OPERATOR_NAME: undefined, GRIEVANCE_OFFICER_NAME: undefined, GRIEVANCE_EMAIL: undefined }));

  it('serves each document as a public page, marked as a draft', async () => {
    for (const doc of ['terms', 'privacy', 'guidelines'] as const) {
      const r = await ctx.http.get(`/legal/${doc}`).expect(200);
      expect(r.headers['content-type']).toContain('text/html');
      expect(r.text).toContain(LEGAL_DOCS[doc].title);
      expect(r.text).toContain('Draft');
      expect(r.text).not.toContain('{{');
    }
    await ctx.http.get('/legal/other').expect(404);
    await ctx.http.get('/legal/constructor').expect(404);
  });

  it('shows the grievance officer everywhere once it is configured, escaped', async () => {
    expect((await ctx.http.get('/v1/legal/current').expect(200)).body.contact).toBeNull();
    Object.assign(env, { OPERATOR_NAME: 'Acme <b>', GRIEVANCE_OFFICER_NAME: 'R. Nair', GRIEVANCE_EMAIL: 'help@example.com' });
    const r = await ctx.http.get('/v1/legal/current').expect(200);
    expect(r.body.texts).toEqual(LEGAL_DOCS);
    expect(r.body.contact).toEqual({ operator: 'Acme <b>', officer: 'R. Nair', email: 'help@example.com' });
    const page = (await ctx.http.get('/legal/privacy')).text;
    expect(page).toContain('Acme &lt;b&gt;');
    expect(page).toContain('help@example.com');
  });

  it('explains account deletion on a public page that does not need the app', async () => {
    Object.assign(env, { OPERATOR_NAME: 'Acme', GRIEVANCE_OFFICER_NAME: 'R. Nair', GRIEVANCE_EMAIL: 'help@example.com' });
    const r = await ctx.http.get('/legal/delete-account').expect(200);
    for (const s of ['MILA', 'mailto:help@example.com', '30 days', 'Delete Account']) expect(r.text).toContain(s);
  });

  it('refuses to start in production without a contact or with draft texts', () => {
    const prod = { ...env, NODE_ENV: 'production' as const, OPERATOR_NAME: 'Acme', GRIEVANCE_OFFICER_NAME: 'R. Nair', GRIEVANCE_EMAIL: 'help@example.com' };
    const final = { terms: { draft: false }, privacy: { draft: false }, guidelines: { draft: false } };
    expect(() => assertLegalReady(prod, final)).not.toThrow();
    expect(() => assertLegalReady({ ...prod, GRIEVANCE_EMAIL: undefined }, final)).toThrow(/GRIEVANCE_EMAIL/);
    expect(() => assertLegalReady(prod, { ...final, privacy: { draft: true } })).toThrow(/privacy/);
    expect(() => assertLegalReady({ ...prod, NODE_ENV: 'staging' }, { ...final, privacy: { draft: true } })).not.toThrow();
    expect(() => loadEnv({ ...process.env, GRIEVANCE_EMAIL: 'nope' })).toThrow(/GRIEVANCE_EMAIL/);
  });

  it('gives a complaint the 7-day deadline of the IT Rules', async () => {
    const me = await makeUser(ctx);
    const r = await ctx.http.post('/v1/me/grievances').set(me.auth).send({ category: 'safety', message: 'Someone is using my photos' }).expect(201);
    const days = (Date.parse(r.body.dueAt) - Date.now()) / 86400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);
  });

  it('removes the birth date, swipes, usage and blocks of a purged account', async () => {
    const me = await makeUser(ctx);
    const other = await makeUser(ctx);
    await ctx.prisma.swipe.create({ data: { id: newId(), actorId: me.userId, targetId: other.userId, action: 'like' } });
    await ctx.prisma.block.create({ data: { blockerId: me.userId, blockedId: other.userId } });
    await ctx.prisma.dailyUsage.create({ data: { userId: me.userId, usageDate: new Date('2026-01-01') } });
    await ctx.http.delete('/v1/me').set(me.auth).expect(202);
    await ctx.app.get(RetentionService).runAll(new Date(Date.now() + 31 * 86400_000));
    expect(await ctx.prisma.ageVerification.count({ where: { userId: me.userId } })).toBe(0);
    expect(await ctx.prisma.swipe.count({ where: { actorId: me.userId } })).toBe(0);
    expect(await ctx.prisma.block.count({ where: { blockerId: me.userId } })).toBe(0);
    expect(await ctx.prisma.dailyUsage.count({ where: { userId: me.userId } })).toBe(0);
    expect(await ctx.prisma.ageVerification.count({ where: { userId: other.userId } })).toBe(1);
  });
});
