import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type Platform } from '@prisma/client';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { OTP_MAX_ATTEMPTS, OTP_TTL_SECONDS, REFRESH_TOKEN_TTL_DAYS, phoneE164, type TokenPair } from '@mila/shared';
import { AppError, notEligible } from '../../common/errors';
import { newId } from '../../common/ids';
import { ENV, type Env } from '../../config/env';
import { JwtService } from '../../guards/jwt.service';
import { AppConfigService } from '../../infra/app-config.service';
import { AuditService } from '../../infra/audit.service';
import { PhoneCryptoService } from '../../infra/phone-crypto.service';
import { PrismaService, type Tx } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { FIREBASE_VERIFIER, type FirebaseTokenVerifier } from './firebase-verifier';
import { OTP_PROVIDER, type OtpProvider } from './otp.provider';

interface DeviceInfo {
  deviceId: string;
  platform: Platform;
  userAgent?: string;
  ip?: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly prisma: PrismaService,
    private readonly phones: PhoneCryptoService,
    private readonly jwt: JwtService,
    private readonly rl: RateLimitService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    @Inject(OTP_PROVIDER) private readonly otp: OtpProvider,
    @Inject(FIREBASE_VERIFIER) private readonly firebase: FirebaseTokenVerifier,
  ) {}

  private async assertLoginEnabled() {
    if (!(await this.config.get('login_enabled'))) throw notEligible('LOGIN_DISABLED', 'Sign-in is paused for maintenance. Try again soon.');
  }
  private codeHash(phoneHash: string, challengeId: string, code: string) {
    return createHmac('sha256', this.env.OTP_PEPPER).update(`${phoneHash}:${challengeId}:${code}`).digest('hex');
  }

  // ---------------- OTP (local dev / fallback) ----------------
  async startOtp(phone: string, ip?: string): Promise<{ expiresInSeconds: number; devCode?: string }> {
    await this.assertLoginEnabled();
    const phoneHash = this.phones.hash(phone);
    await this.rl.enforce(`otp:phone:${phoneHash}`, 3, 600, 'Too many codes requested. Try again in a few minutes.');
    if (ip) await this.rl.enforce(`otp:ip:${ip}`, 10, 3600);
    const id = newId();
    // Staging testers share one code (env.ts refuses it in every other environment).
    const code = this.env.TEST_LOGIN_CODE ?? String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.otpChallenge.create({
      data: { id, phoneHash, codeHash: this.codeHash(phoneHash, id, code), expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000), ip },
    });
    await this.otp.send(phone, code);
    return { expiresInSeconds: OTP_TTL_SECONDS, ...(this.env.DEV_OTP_ECHO && ['development', 'test'].includes(this.env.NODE_ENV) ? { devCode: code } : {}) };
  }

  async verifyOtp(phone: string, code: string, device: DeviceInfo): Promise<TokenPair> {
    await this.assertLoginEnabled();
    const phoneHash = this.phones.hash(phone);
    if (device.ip) await this.rl.enforce(`otpv:ip:${device.ip}`, 30, 3600);
    const ch = await this.prisma.otpChallenge.findFirst({
      where: { phoneHash, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    const bad = () => new AppError('VALIDATION_FAILED', 'That code is not right or has expired', { reason: 'OTP_INVALID' });
    if (!ch || ch.expiresAt < new Date() || ch.attempts >= OTP_MAX_ATTEMPTS) throw bad();
    const expected = Buffer.from(ch.codeHash, 'hex');
    const actual = Buffer.from(this.codeHash(phoneHash, ch.id, code), 'hex');
    if (!timingSafeEqual(expected, actual)) {
      // Conditional increment so parallel guesses can't exceed the attempt limit.
      await this.prisma.otpChallenge.updateMany({ where: { id: ch.id, attempts: { lt: OTP_MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
      throw bad();
    }
    const consumed = await this.prisma.otpChallenge.updateMany({ where: { id: ch.id, consumedAt: null }, data: { consumedAt: new Date() } });
    if (consumed.count !== 1) throw bad();
    return this.loginByPhone(phone, device, 'otp');
  }

  // ---------------- Firebase phone auth (staging / prod) ----------------
  async loginWithFirebase(idToken: string, device: DeviceInfo): Promise<TokenPair> {
    await this.assertLoginEnabled();
    if (device.ip) await this.rl.enforce(`fb:ip:${device.ip}`, 30, 3600);
    const r = await this.firebase.verify(idToken);
    if (!r.ok) throw new AppError('UNAUTHENTICATED', 'Phone sign-in could not be verified', { reason: r.reason.toUpperCase() });
    const parsed = phoneE164.safeParse(r.phoneE164);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', 'MILA is available for Indian mobile numbers only');
    return this.loginByPhone(parsed.data, device, 'firebase');
  }

  /** Scripts only (bots, audio check): a session for a fake user made by seed:dev. */
  async sessionForSeedUser(phone: string): Promise<TokenPair> {
    if (this.env.NODE_ENV === 'production') throw new Error('Not available in production');
    if (!/^\+919999[09]\d{5}$/.test(phone)) throw new Error('Not a seed phone number');
    return this.loginByPhone(phone, { deviceId: 'seed-tooling', platform: 'android' }, 'tooling');
  }

  private async loginByPhone(phone: string, device: DeviceInfo, via: string): Promise<TokenPair> {
    const phoneHash = this.phones.hash(phone);
    let isNewUser = false;
    let user = await this.prisma.user.findUnique({ where: { phoneHash } });
    if (!user) {
      const { enc, version } = this.phones.encrypt(phone);
      try {
        user = await this.prisma.user.create({
          data: { id: newId(), phoneHash, phoneEnc: enc, phoneKeyVersion: version, phoneVerifiedAt: new Date() },
        });
        isNewUser = true;
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
        user = await this.prisma.user.findUniqueOrThrow({ where: { phoneHash } });
      }
    }
    if (user.status === 'banned') throw notEligible('ACCOUNT_INACTIVE', 'This account can no longer sign in');
    if (user.status === 'deleted') throw notEligible('ACCOUNT_INACTIVE', 'This account was deleted');
    const pair = await this.prisma.$transaction((tx) => this.createSession(tx, user!.id, user!.role, newId(), device));
    await this.audit.record({ actorId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id, meta: { via, platform: device.platform }, ip: device.ip });
    return { ...pair, isNewUser };
  }

  private async createSession(tx: Tx, userId: string, role: string, familyId: string, device: DeviceInfo) {
    const refreshToken = randomBytes(32).toString('base64url');
    await tx.authSession.create({
      data: {
        id: newId(),
        userId,
        familyId,
        refreshTokenHash: sha256(refreshToken),
        deviceId: device.deviceId,
        platform: device.platform,
        userAgent: device.userAgent?.slice(0, 200),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86400_000),
      },
    });
    const access = await this.jwt.sign({ sub: userId, sid: familyId, role });
    return { accessToken: access.token, accessExpiresAt: access.expiresAt.toISOString(), refreshToken, isNewUser: false };
  }

  /** Rotates the refresh token. Reusing an already-rotated token revokes the whole family (theft). */
  async refresh(refreshToken: string, meta: { userAgent?: string; ip?: string }): Promise<TokenPair> {
    const hash = sha256(refreshToken);
    const row = await this.prisma.authSession.findUnique({ where: { refreshTokenHash: hash }, include: { user: true } });
    const denied = () => new AppError('UNAUTHENTICATED', 'Session expired');
    if (!row) throw denied();
    if (row.rotatedAt || row.revokedAt) {
      if (row.rotatedAt && !row.revokedAt) {
        await this.prisma.authSession.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
        await this.audit.record({ actorId: row.userId, action: 'auth.refresh_reuse', targetType: 'session', targetId: row.familyId, ip: meta.ip });
      }
      throw denied();
    }
    if (row.expiresAt < new Date() || ['banned', 'deleted'].includes(row.user.status)) throw denied();
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authSession.updateMany({ where: { id: row.id, rotatedAt: null, revokedAt: null }, data: { rotatedAt: new Date() } });
      if (claimed.count !== 1) {
        await tx.authSession.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
        throw denied();
      }
      return this.createSession(tx, row.userId, row.user.role, row.familyId, {
        deviceId: row.deviceId,
        platform: row.platform,
        userAgent: meta.userAgent ?? row.userAgent ?? undefined,
      });
    });
  }

  async logout(userId: string, familyId: string) {
    await this.prisma.authSession.updateMany({ where: { userId, familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async logoutAll(userId: string) {
    await this.prisma.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.record({ actorId: userId, action: 'auth.logout_all', targetType: 'user', targetId: userId });
  }

  async listSessions(userId: string, currentFamilyId: string) {
    const rows = await this.prisma.authSession.findMany({
      where: { userId, revokedAt: null, rotatedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.familyId,
      platform: r.platform,
      userAgent: r.userAgent,
      lastUsedAt: r.createdAt.toISOString(),
      current: r.familyId === currentFamilyId,
    }));
  }

  /** IDOR-safe: only revokes a family owned by the caller; a foreign id looks like "not found". */
  async revokeSession(userId: string, familyId: string) {
    const r = await this.prisma.authSession.updateMany({ where: { userId, familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (r.count === 0) throw new AppError('NOT_FOUND', 'Session not found');
  }
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
