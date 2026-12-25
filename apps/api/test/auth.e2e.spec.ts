import { createApp, resetDb, login, bearer, nextPhone, type Ctx } from './helpers';

describe('A01/A01b/P01/P02 auth, sessions and phone privacy', () => {
  let ctx: Ctx;
  beforeAll(async () => (ctx = await createApp()));
  afterAll(async () => ctx.app.close());
  beforeEach(async () => resetDb(ctx));

  it('OTP happy path creates a user and returns our own token pair', async () => {
    const phone = nextPhone();
    const s = await ctx.http.post('/v1/auth/otp/start').send({ phone }).expect(200);
    expect(s.body.devCode).toMatch(/^\d{6}$/);
    const v = await ctx.http.post('/v1/auth/otp/verify').send({ phone, code: s.body.devCode, deviceId: 'device-123456', platform: 'android' }).expect(200);
    expect(v.body).toMatchObject({ isNewUser: true });
    expect(v.body.accessToken.split('.')).toHaveLength(3);
    const me = await ctx.http.get('/v1/me').set(bearer(v.body.accessToken)).expect(200);
    expect(me.body.phone).toBe(phone); // owner only
  });

  it('rejects a wrong code and locks after 5 attempts', async () => {
    const phone = nextPhone();
    const s = await ctx.http.post('/v1/auth/otp/start').send({ phone }).expect(200);
    const wrong = s.body.devCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await ctx.http.post('/v1/auth/otp/verify').send({ phone, code: wrong, deviceId: 'device-123456', platform: 'android' }).expect(400);
      expect(r.body.error).toMatchObject({ code: 'VALIDATION_FAILED', retryable: false });
      expect(r.body.error.correlationId).toBeTruthy();
    }
    await ctx.http.post('/v1/auth/otp/verify').send({ phone, code: s.body.devCode, deviceId: 'device-123456', platform: 'android' }).expect(400);
  });

  it('rejects an expired code', async () => {
    const phone = nextPhone();
    const s = await ctx.http.post('/v1/auth/otp/start').send({ phone }).expect(200);
    await ctx.prisma.otpChallenge.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await ctx.http.post('/v1/auth/otp/verify').send({ phone, code: s.body.devCode, deviceId: 'device-123456', platform: 'android' }).expect(400);
  });

  it('rate limits OTP requests per phone (3 / 10 min)', async () => {
    const phone = nextPhone();
    for (let i = 0; i < 3; i++) await ctx.http.post('/v1/auth/otp/start').send({ phone }).expect(200);
    const r = await ctx.http.post('/v1/auth/otp/start').send({ phone }).expect(429);
    expect(r.body.error.code).toBe('RATE_LIMITED');
  });

  it('rotates refresh tokens; reusing an old one revokes the whole family', async () => {
    const u = await login(ctx);
    const r1 = await ctx.http.post('/v1/auth/refresh').send({ refreshToken: u.refresh }).expect(200);
    expect(r1.body.refreshToken).not.toBe(u.refresh);
    await ctx.http.get('/v1/me').set(bearer(r1.body.accessToken)).expect(200);
    // Theft: the old token comes back.
    await ctx.http.post('/v1/auth/refresh').send({ refreshToken: u.refresh }).expect(401);
    // The legitimate newer token is now dead too, and so is the access token.
    await ctx.http.post('/v1/auth/refresh').send({ refreshToken: r1.body.refreshToken }).expect(401);
    await ctx.http.get('/v1/me').set(bearer(r1.body.accessToken)).expect(401);
  });

  it('logout revokes the session', async () => {
    const u = await login(ctx);
    await ctx.http.post('/v1/auth/logout').set(bearer(u.access)).expect(204);
    await ctx.http.get('/v1/me').set(bearer(u.access)).expect(401);
    await ctx.http.post('/v1/auth/refresh').send({ refreshToken: u.refresh }).expect(401);
  });

  it('lists and revokes only your own sessions (IDOR)', async () => {
    const a = await login(ctx);
    const a2 = await login(ctx, a.phone);
    const b = await login(ctx);
    const list = await ctx.http.get('/v1/me/sessions').set(bearer(a.access)).expect(200);
    expect(list.body).toHaveLength(2);
    const bSessions = await ctx.http.get('/v1/me/sessions').set(bearer(b.access)).expect(200);
    await ctx.http.delete(`/v1/me/sessions/${bSessions.body[0].id}`).set(bearer(a.access)).expect(404);
    await ctx.http.get('/v1/me').set(bearer(b.access)).expect(200);
    const other = list.body.find((s: { current: boolean }) => !s.current);
    await ctx.http.delete(`/v1/me/sessions/${other.id}`).set(bearer(a.access)).expect(204);
    await ctx.http.get('/v1/me').set(bearer(a2.access)).expect(401);
    await ctx.http.post('/v1/auth/logout-all').set(bearer(a.access)).expect(204);
    await ctx.http.get('/v1/me').set(bearer(a.access)).expect(401);
  });

  it('login kill switch blocks new logins', async () => {
    await ctx.prisma.appConfig.update({ where: { key: 'login_enabled' }, data: { value: false } });
    ctx.config.invalidate();
    const r = await ctx.http.post('/v1/auth/otp/start').send({ phone: nextPhone() }).expect(403);
    expect(r.body.error).toMatchObject({ code: 'NOT_ELIGIBLE', reason: 'LOGIN_DISABLED' });
  });

  it('never stores a plaintext phone number anywhere in the database', async () => {
    const u = await login(ctx);
    const digits = u.phone.slice(3);
    const cols = await ctx.prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type IN ('text', 'character varying', 'jsonb', 'inet')`;
    for (const c of cols) {
      const hits = await ctx.prisma.$queryRawUnsafe<{ n: bigint }[]>(
        `SELECT count(*)::bigint AS n FROM "${c.table_name}" WHERE "${c.column_name}"::text LIKE $1`, `%${digits}%`);
      expect({ col: `${c.table_name}.${c.column_name}`, n: Number(hits[0]!.n) }).toEqual({ col: `${c.table_name}.${c.column_name}`, n: 0 });
    }
  });

  it('decrypts phones written with an older key version (rotation read path) and fails on unknown keys', async () => {
    const enc = ctx.phones.encrypt('+919847012345');
    expect(enc.version).toBe(2);
    expect(ctx.phones.decrypt(enc.enc)).toBe('+919847012345');
    const v1 = enc.enc.replace(/^v2:/, 'v1:');
    expect(() => ctx.phones.decrypt(v1)).toThrow(); // wrong key for that ciphertext
    expect(() => ctx.phones.decrypt(enc.enc.replace(/^v2:/, 'v9:'))).toThrow();
  });

  describe('Firebase login', () => {
    const body = (idToken: string) => ({ idToken, deviceId: 'device-123456', platform: 'android' });
    it('creates then finds the user by phone', async () => {
      ctx.firebase.tokens.set('t'.repeat(30), { ok: true, phoneE164: '+919847000111', uid: 'u1' });
      const a = await ctx.http.post('/v1/auth/firebase').send(body('t'.repeat(30))).expect(200);
      expect(a.body.isNewUser).toBe(true);
      const b = await ctx.http.post('/v1/auth/firebase').send(body('t'.repeat(30))).expect(200);
      expect(b.body.isNewUser).toBe(false);
    });
    it.each(['expired', 'revoked', 'no_phone', 'wrong_provider', 'wrong_project'] as const)('rejects %s tokens', async (reason) => {
      ctx.firebase.tokens.set('x'.repeat(30), { ok: false, reason });
      const r = await ctx.http.post('/v1/auth/firebase').send(body('x'.repeat(30))).expect(401);
      expect(r.body.error.code).toBe('UNAUTHENTICATED');
    });
    it('rejects banned users', async () => {
      ctx.firebase.tokens.set('b'.repeat(30), { ok: true, phoneE164: '+919847000222', uid: 'u2' });
      const a = await ctx.http.post('/v1/auth/firebase').send(body('b'.repeat(30))).expect(200);
      const me = await ctx.http.get('/v1/me').set(bearer(a.body.accessToken)).expect(200);
      await ctx.prisma.user.update({ where: { id: me.body.userId }, data: { status: 'banned' } });
      await ctx.http.post('/v1/auth/firebase').send(body('b'.repeat(30))).expect(403);
      await ctx.http.get('/v1/me').set(bearer(a.body.accessToken)).expect(401);
    });
  });

  describe('SMS sign-in on the test server', () => {
    const WEB = { apiKey: 'AIza-public', authDomain: 'mila-test.firebaseapp.com', projectId: 'mila-test', appId: '1:1:web:1' };
    const start = (phone: string, ip = '10.0.0.1') => ctx.http.post('/v1/auth/otp/start').set('X-Forwarded-For', ip).send({ phone });
    let env: { TEST_LOGIN_CODE?: string; FIREBASE_WEB_CONFIG?: typeof WEB };
    beforeEach(async () => {
      const { ENV } = await import('../src/config/env');
      env = ctx.app.get(ENV);
      env.TEST_LOGIN_CODE = '482913';
      env.FIREBASE_WEB_CONFIG = WEB;
      ctx.app.getHttpAdapter().getInstance().set('trust proxy', 1); // as on the server
    });
    afterEach(() => {
      delete env.TEST_LOGIN_CODE;
      delete env.FIREBASE_WEB_CONFIG;
      ctx.app.getHttpAdapter().getInstance().set('trust proxy', false);
    });

    it('sends real numbers to Firebase and never accepts the shared test code for them', async () => {
      const phone = nextPhone();
      const r = await start(phone).expect(200);
      expect(r.body).toEqual({ via: 'sms', firebase: WEB });
      expect(await ctx.prisma.otpChallenge.count()).toBe(0);
      await ctx.http.post('/v1/auth/otp/verify').send({ phone, code: '482913', deviceId: 'device-123456', platform: 'web' }).expect(400);
    });

    it('keeps the test code for the fake people', async () => {
      expect((await start('+919999000001').expect(200)).body.via).toBe('code');
      await ctx.http.post('/v1/auth/otp/verify').send({ phone: '+919999000001', code: '482913', deviceId: 'device-123456', platform: 'web' }).expect(200);
    });

    it('refuses a test code asked for before SMS was turned on', async () => {
      const phone = nextPhone();
      delete env.TEST_LOGIN_CODE;
      const dev = await start(phone).expect(200);
      env.TEST_LOGIN_CODE = '482913';
      await ctx.http.post('/v1/auth/otp/verify').send({ phone, code: dev.body.devCode, deviceId: 'device-123456', platform: 'web' }).expect(400);
    });

    it('limits SMS per number, per network and for the whole day', async () => {
      const phone = nextPhone();
      for (let i = 0; i < 3; i++) await start(phone, `10.0.1.${i}`).expect(200);
      await start(phone, '10.0.1.9').expect(429);
      // One household or one rented server gets a whole IPv6 /64, so changing the last half doesn't help.
      for (let i = 0; i < 10; i++) await start(nextPhone(), `2001:db8:1:1::${i + 1}`).expect(200);
      await start(nextPhone(), '2001:db8:1:1:ffff::1').expect(429);
      await start(nextPhone(), '2001:db8:1:2::1').expect(200);
      await ctx.prisma.appConfig.upsert({ where: { key: 'sms_per_day' }, create: { key: 'sms_per_day', value: 15 }, update: { value: 15 } });
      ctx.config.invalidate();
      await start(nextPhone(), '10.0.2.1').expect(200); // number 15 today
      const full = await start(nextPhone(), '10.0.2.2').expect(429);
      expect(full.body.error.message).toMatch(/today/);
      await start('+919999000001', '10.0.2.3').expect(200); // costs nothing
    });
  });

  it('App Check: missing or invalid attestation is NOT_ELIGIBLE when enforced', async () => {
    const { ENV } = await import('../src/config/env');
    const e = ctx.app.get(ENV) as { APP_CHECK_ENFORCE: boolean };
    e.APP_CHECK_ENFORCE = true;
    try {
      const r = await ctx.http.post('/v1/auth/otp/start').send({ phone: nextPhone() }).expect(403);
      expect(r.body.error.reason).toBe('APP_CHECK_FAILED');
      await ctx.http.post('/v1/auth/otp/start').set('X-Firebase-AppCheck', 'forged').send({ phone: nextPhone() }).expect(403);
      await ctx.http.post('/v1/auth/otp/start').set('X-Firebase-AppCheck', 'good-attestation').send({ phone: nextPhone() }).expect(200);
    } finally {
      e.APP_CHECK_ENFORCE = false;
    }
  });

  it('health is ok with Postgres and Redis up, and errors carry a correlation id', async () => {
    const h = await ctx.http.get('/v1/health').expect(200);
    expect(h.body).toEqual({ status: 'ok', checks: { postgres: 'ok', redis: 'ok' } });
    const r = await ctx.http.get('/v1/nope').set('X-Request-Id', 'abcdefgh1234').expect(404);
    expect(r.body.error).toMatchObject({ code: 'NOT_FOUND', correlationId: 'abcdefgh1234' });
    expect(r.headers['x-request-id']).toBe('abcdefgh1234');
  });

  it('rejects tampered JWTs', async () => {
    const u = await login(ctx);
    const [h, p, s] = u.access.split('.');
    const payload = JSON.parse(Buffer.from(p!, 'base64url').toString());
    payload.role = 'admin';
    const forged = `${h}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${s}`;
    await ctx.http.get('/v1/me').set(bearer(forged)).expect(401);
  });
});
