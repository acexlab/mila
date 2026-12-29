import { newId } from '../src/common/ids';
import { bearer, createApp, login, makeUser, resetDb, type Ctx } from './helpers';

/** F04/F05/F06: database rules are enforced by Postgres itself, plus idempotency. */
describe('database constraints and idempotency', () => {
  let ctx: Ctx;
  beforeAll(async () => (ctx = await createApp()));
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));

  const raw = (sql: string, ...args: unknown[]) => ctx.prisma.$executeRawUnsafe(sql, ...args);

  it('keeps every raw-SQL index and constraint (Prisma would silently drop them)', async () => {
    const idx = await ctx.prisma.$queryRaw<{ indexname: string }[]>`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`;
    const names = idx.map((i) => i.indexname);
    for (const n of ['live_participants_one_active', 'matches_one_active_pair', 'swipes_reciprocal_like', 'age_verifications_one_final', 'legal_documents_one_current', 'profile_photos_user_position_key', 'membership_entries_reference_once']) {
      expect(names).toContain(n);
    }
  });

  it('blocks self-swipes and duplicate swipes', async () => {
    const a = await makeUser(ctx);
    const b = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    await expect(raw(`INSERT INTO swipes (id, actor_id, target_id, action) VALUES ($1::uuid, $2::uuid, $2::uuid, 'like')`, newId(), a.userId)).rejects.toThrow(/swipes_no_self/);
    await raw(`INSERT INTO swipes (id, actor_id, target_id, action) VALUES ($1::uuid, $2::uuid, $3::uuid, 'like')`, newId(), a.userId, b.userId);
    await expect(raw(`INSERT INTO swipes (id, actor_id, target_id, action) VALUES ($1::uuid, $2::uuid, $3::uuid, 'pass')`, newId(), a.userId, b.userId)).rejects.toThrow();
  });

  it('allows one active match per pair', async () => {
    const [lo, hi] = [newId(), newId()].sort();
    const a = await makeUser(ctx);
    const b = await makeUser(ctx);
    const [x, y] = [a.userId, b.userId].sort();
    void lo; void hi;
    await raw(`INSERT INTO matches (id, user_lo, user_hi, source) VALUES ($1::uuid, $2::uuid, $3::uuid, 'swipe')`, newId(), x, y);
    await expect(raw(`INSERT INTO matches (id, user_lo, user_hi, source) VALUES ($1::uuid, $2::uuid, $3::uuid, 'audio')`, newId(), x, y)).rejects.toThrow(/23505/);
    await expect(raw(`INSERT INTO matches (id, user_lo, user_hi, source) VALUES ($1::uuid, $2::uuid, $3::uuid, 'audio')`, newId(), y, x)).rejects.toThrow(/matches_canonical/);
  });

  it('allows one active live session per user and one decision per user per session', async () => {
    const a = await makeUser(ctx);
    const b = await makeUser(ctx);
    const c = await makeUser(ctx);
    const mk = async (u1: string, u2: string) => {
      const id = newId();
      const [x, y] = [u1, u2].sort();
      await raw(`INSERT INTO live_sessions (id, mode, region_id, user_lo, user_hi, state, updated_at) VALUES ($1::uuid, 'chat', 1, $2::uuid, $3::uuid, 'active', now())`, id, x, y);
      await raw(`INSERT INTO live_participants (session_id, user_id) VALUES ($1::uuid, $2::uuid), ($1::uuid, $3::uuid)`, id, x, y);
      return id;
    };
    const s1 = await mk(a.userId, b.userId);
    await expect(mk(a.userId, c.userId)).rejects.toThrow(/23505/);
    await raw(`INSERT INTO live_decisions (session_id, user_id, decision) VALUES ($1::uuid, $2::uuid, 'continue')`, s1, a.userId);
    await expect(raw(`INSERT INTO live_decisions (session_id, user_id, decision) VALUES ($1::uuid, $2::uuid, 'pass')`, s1, a.userId)).rejects.toThrow();
  });

  it('enforces unique client_msg_id per sender, age range checks, photo positions and append-only audit', async () => {
    const a = await makeUser(ctx);
    await expect(raw(`UPDATE preferences SET age_min = 40, age_max = 30 WHERE user_id = $1::uuid`, a.userId)).rejects.toThrow(/preferences_age_range/);
    await expect(raw(`UPDATE preferences SET age_min = 17 WHERE user_id = $1::uuid`, a.userId)).rejects.toThrow(/preferences_age_range/);
    await expect(raw(`UPDATE preferences SET show_genders = '{}' WHERE user_id = $1::uuid`, a.userId)).rejects.toThrow(/show_genders_nonempty/);
    await expect(raw(`INSERT INTO profile_photos (id, user_id, position, content_type, updated_at) VALUES ($1::uuid, $2::uuid, 0, 'image/jpeg', now())`, newId(), a.userId)).rejects.toThrow(/23505/);
    await expect(raw(`INSERT INTO profile_photos (id, user_id, position, content_type, updated_at) VALUES ($1::uuid, $2::uuid, 6, 'image/jpeg', now())`, newId(), a.userId)).rejects.toThrow(/photo_position_range/);
    const b = await makeUser(ctx);
    const [x, y] = [a.userId, b.userId].sort();
    const m = newId();
    await raw(`INSERT INTO matches (id, user_lo, user_hi, source) VALUES ($1::uuid, $2::uuid, $3::uuid, 'swipe')`, m, x, y);
    const cm = newId();
    await raw(`INSERT INTO messages (id, match_id, sender_id, client_msg_id, body) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'hi')`, newId(), m, a.userId, cm);
    await expect(raw(`INSERT INTO messages (id, match_id, sender_id, client_msg_id, body) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'hi')`, newId(), m, a.userId, cm)).rejects.toThrow();
    await ctx.prisma.auditEvent.create({ data: { action: 'test' } });
    await expect(raw(`UPDATE audit_events SET action = 'x'`)).rejects.toThrow(/append-only/);
    await expect(raw(`DELETE FROM audit_events`)).rejects.toThrow(/append-only/);
  });

  it('idempotency: a retried POST replays the same response and does not run twice; another body is 409', async () => {
    const a = await makeUser(ctx, { gender: 'man', show: ['woman'] });
    const b = await makeUser(ctx, { gender: 'woman', show: ['man'] });
    const send = (target: string, action = 'like') =>
      ctx.http.post('/v1/discover/swipes').set(a.auth).set('Idempotency-Key', 'key-123456789').send({ targetId: target, action });
    const r1 = await send(b.userId).expect(200);
    const r2 = await send(b.userId).expect(200);
    expect(r2.body).toEqual(r1.body);
    expect(r2.headers['idempotent-replay']).toBe('true');
    const usage = await ctx.prisma.dailyUsage.findFirst({ where: { userId: a.userId } });
    expect(usage?.swipesUsed).toBe(1);
    expect(await ctx.prisma.swipe.count({ where: { actorId: a.userId } })).toBe(1);
    const r3 = await send(b.userId, 'pass').expect(409);
    expect(r3.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    await ctx.http.post('/v1/discover/swipes').set(a.auth).send({ targetId: b.userId, action: 'like' }).expect(400);
  });
});

describe('global rate limit', () => {
  let ctx: Ctx;
  beforeAll(async () => (ctx = await createApp()));
  afterAll(async () => ctx.app.close());

  it('counts signed-in people separately when they share one IP address', async () => {
    await resetDb(ctx);
    const [a, b] = [await login(ctx), await login(ctx)];
    await ctx.redis.client.set(`rl:global:user:${a.userId}`, 300, 'EX', 60);
    await ctx.http.get('/v1/me').set(bearer(a.access)).expect(429);
    await ctx.http.get('/v1/me').set(bearer(b.access)).expect(200);
  });
});
