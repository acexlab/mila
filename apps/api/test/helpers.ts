import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import request from 'supertest';
import { LEGAL_VERSIONS, PRIVATE_ANSWERS_CONSENT_VERSION } from '@mila/shared';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadEnv } from '../src/config/env';
import { newId } from '../src/common/ids';
import { APP_CHECK_VERIFIER, type AppCheckVerifier } from '../src/guards/app-check';
import { PhoneCryptoService } from '../src/infra/phone-crypto.service';
import { PrismaService } from '../src/infra/prisma.service';
import { RedisService } from '../src/infra/redis.service';
import { StorageService } from '../src/infra/storage.service';
import { AppConfigService } from '../src/infra/app-config.service';
import { FIREBASE_VERIFIER, type FirebaseTokenVerifier, type FirebaseVerifyResult } from '../src/modules/auth/firebase-verifier';
import { LIVEKIT, type LiveKitGateway } from '../src/modules/live/livekit.gateway';
import { seedBase } from '../prisma/seed-data';

export class FakeFirebase implements FirebaseTokenVerifier {
  tokens = new Map<string, FirebaseVerifyResult>();
  async verify(t: string) {
    return this.tokens.get(t) ?? { ok: false as const, reason: 'invalid' as const };
  }
}
export class FakeAppCheck implements AppCheckVerifier {
  async verify(t: string) {
    return t === 'good-attestation';
  }
}
export class FakeLiveKit implements LiveKitGateway {
  url = 'ws://livekit.test';
  rooms = new Set<string>();
  failCreate = false;
  async createRoom(n: string) {
    if (this.failCreate) throw new Error('down');
    this.rooms.add(n);
  }
  async deleteRoom(n: string) {
    this.rooms.delete(n);
  }
  async audioToken(room: string, identity: string) {
    return `token:${room}:${identity}`;
  }
  async receiveWebhook(raw: string, auth?: string) {
    if (auth !== 'valid-signature') throw new Error('bad sig');
    return JSON.parse(raw) as { event: string; room?: string; identity?: string };
  }
}

export interface Ctx {
  app: INestApplication;
  http: ReturnType<typeof request>;
  prisma: PrismaService;
  redis: RedisService;
  firebase: FakeFirebase;
  livekit: FakeLiveKit;
  phones: PhoneCryptoService;
  config: AppConfigService;
}

export async function createApp(): Promise<Ctx> {
  const firebase = new FakeFirebase();
  const livekit = new FakeLiveKit();
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(FIREBASE_VERIFIER).useValue(firebase)
    .overrideProvider(APP_CHECK_VERIFIER).useValue(new FakeAppCheck())
    .overrideProvider(LIVEKIT).useValue(livekit)
    .compile();
  const app = mod.createNestApplication({ rawBody: true, logger: false });
  configureApp(app, loadEnv());
  await app.init();
  const prisma = app.get(PrismaService);
  await seedBase(prisma);
  return {
    app, http: request(app.getHttpServer()), prisma, redis: app.get(RedisService), firebase, livekit,
    phones: app.get(PhoneCryptoService), config: app.get(AppConfigService),
  };
}

const KEEP = new Set(['launch_regions', 'cities', 'prompt_catalog', 'interests', 'legal_documents', '_prisma_migrations']);
export async function resetDb(ctx: Ctx) {
  const tables = await ctx.prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  const list = tables.map((t) => t.tablename).filter((t) => !KEEP.has(t)).map((t) => `"${t}"`).join(', ');
  await ctx.prisma.$executeRawUnsafe(`ALTER TABLE audit_events DISABLE TRIGGER audit_events_no_update`);
  await ctx.prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
  await ctx.prisma.$executeRawUnsafe(`ALTER TABLE audit_events ENABLE TRIGGER audit_events_no_update`);
  await seedBase(ctx.prisma);
  ctx.config.invalidate();
  await ctx.redis.client.flushdb();
}

let phoneSeq = 0;
export const nextPhone = () => `+9198${String(1e8 + phoneSeq++).slice(1)}`;

/** Signs in through the real OTP endpoints. */
export async function login(ctx: Ctx, phone = nextPhone(), deviceId = `device-${newId()}`) {
  // Tests create many users from one IP; reset only the per-IP limits (per-phone limits stay).
  const ipKeys = await ctx.redis.client.keys('rl:*ip:*');
  const globalKeys = await ctx.redis.client.keys('rl:global:*');
  if (ipKeys.length + globalKeys.length) await ctx.redis.client.del(...ipKeys, ...globalKeys);
  const s = await ctx.http.post('/v1/auth/otp/start').send({ phone }).expect(200);
  const v = await ctx.http.post('/v1/auth/otp/verify').send({ phone, code: s.body.devCode, deviceId, platform: 'android' }).expect(200);
  const me = await ctx.http.get('/v1/me').set('Authorization', `Bearer ${v.body.accessToken}`).expect(200);
  return { phone, userId: me.body.userId as string, access: v.body.accessToken as string, refresh: v.body.refreshToken as string, deviceId };
}

let photoBuf: Buffer | null = null;
async function photo(): Promise<Buffer> {
  photoBuf ??= await sharp({ create: { width: 64, height: 80, channels: 3, background: '#E9573F' } }).jpeg().toBuffer();
  return photoBuf;
}

export interface UserSpec {
  gender?: 'man' | 'woman' | 'non_binary';
  show?: ('man' | 'woman' | 'non_binary')[];
  age?: number;
  ageMin?: number;
  ageMax?: number;
  city?: string;
  cityPrefs?: string[];
  intent?: 'long_term' | 'figuring_it_out' | 'friendship_first';
  interests?: string[];
  name?: string;
  photos?: number;
  answers?: Record<string, string>;
  priorities?: string[];
  privateAnswers?: Record<string, string>;
  plan?: 'premium' | 'super_premium';
}

/** Fast path: an eligible, completed user written straight to the DB, plus a real session. */
export async function makeUser(ctx: Ctx, spec: UserSpec = {}) {
  const u = await login(ctx);
  const cities = await ctx.prisma.city.findMany();
  const cityId = (n: string) => cities.find((c) => c.name === n)!.id;
  const year = new Date().getUTCFullYear() - (spec.age ?? 26);
  const birthDate = new Date(`${year}-01-15T00:00:00Z`);
  await ctx.prisma.ageVerification.create({ data: { id: newId(), userId: u.userId, provider: 'mock', status: 'passed', birthDate, ageYears: spec.age ?? 26, verifiedAt: new Date() } });
  await ctx.prisma.profile.upsert({
    where: { userId: u.userId },
    create: { userId: u.userId, firstName: spec.name ?? 'Test', birthDate, gender: spec.gender ?? 'man', intent: spec.intent ?? 'long_term', cityId: cityId(spec.city ?? 'Kochi') },
    update: {},
  });
  await ctx.prisma.profilePrompt.create({ data: { userId: u.userId, position: 0, promptId: 1, answer: 'Filter coffee and a long walk.' } });
  const ints = await ctx.prisma.interest.findMany({ where: { slug: { in: spec.interests ?? ['music', 'trekking', 'cinema'] } } });
  await ctx.prisma.userInterest.createMany({ data: ints.map((i) => ({ userId: u.userId, interestId: i.id })) });
  await ctx.prisma.preference.create({
    data: {
      userId: u.userId, showGenders: spec.show ?? ['woman'], ageMin: spec.ageMin ?? 18, ageMax: spec.ageMax ?? 99,
      intents: [], cityIds: (spec.cityPrefs ?? []).map(cityId),
    },
  });
  await ctx.prisma.matchAnswer.createMany({
    data: Object.entries(spec.answers ?? {}).map(([questionId, o]) => ({ userId: u.userId, questionId, optionIds: [o], priority: !!spec.priorities?.includes(questionId) })),
  });
  if (spec.plan) {
    const ends = new Date(Date.now() + 30 * 86400_000);
    await ctx.prisma.membership.create({ data: { userId: u.userId, endsAt: ends, superEndsAt: spec.plan === 'super_premium' ? ends : null } });
  }
  if (spec.privateAnswers) {
    await ctx.prisma.privateAnswerConsent.create({
      data: { userId: u.userId, version: PRIVATE_ANSWERS_CONSENT_VERSION, answers: { create: Object.entries(spec.privateAnswers).map(([questionId, o]) => ({ questionId, optionIds: [o] })) } },
    });
  }
  for (const [doc, version] of Object.entries(LEGAL_VERSIONS)) {
    await ctx.prisma.consent.create({ data: { id: newId(), userId: u.userId, doc: doc as 'terms', version } });
  }
  const storage = ctx.app.get(StorageService);
  for (let i = 0; i < (spec.photos ?? 2); i++) {
    const id = newId();
    const pre = `photos/${u.userId}/${id}`;
    for (const k of ['display', 'thumb', 'blur']) await storage.put(`${pre}/${k}.jpg`, await photo(), 'image/jpeg');
    await ctx.prisma.profilePhoto.create({
      data: { id, userId: u.userId, position: i, contentType: 'image/jpeg', state: 'approved', displayKey: `${pre}/display.jpg`, thumbKey: `${pre}/thumb.jpg`, blurredKey: `${pre}/blur.jpg` },
    });
  }
  await ctx.prisma.profile.update({ where: { userId: u.userId }, data: { completedAt: new Date() } });
  await ctx.prisma.user.update({ where: { id: u.userId }, data: { lastActiveAt: new Date() } });
  return { ...u, auth: { Authorization: `Bearer ${u.access}` } };
}

export const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
