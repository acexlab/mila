import { Injectable } from '@nestjs/common';
import type { StaffAccount } from '@prisma/client';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { AdminLoginInput, StaffRole } from '@mila/shared';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { PhoneCryptoService } from '../../infra/phone-crypto.service';
import { PrismaService } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { sha256 } from '../auth/auth.service';
import { base32, matchTotpStep } from './totp';

export const STAFF_SESSION_HOURS = 8;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, fail) => scrypt(password.normalize('NFKC'), salt, 32, SCRYPT, (e, k) => (e ? fail(e) : ok(k))));
async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('base64url')}.${(await derive(password, salt)).toString('base64url')}`;
}
async function passwordMatches(password: string, stored: string) {
  const [salt, key] = stored.split('.').map((x) => Buffer.from(x, 'base64url')) as [Buffer, Buffer];
  return timingSafeEqual(await derive(password, salt), key);
}
/** Checked when the username is unknown, so the answer takes as long as for a real one. */
const NOBODY = `${Buffer.alloc(16).toString('base64url')}.${Buffer.alloc(32).toString('base64url')}`;

export type LoginResult = { step: 'enroll'; secret: string; uri: string } | { step: 'done'; token: string; staff: StaffAccount };

/** Console accounts: password plus an authenticator code, 8-hour sessions, nothing shared with app users. */
@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: PhoneCryptoService,
    private readonly rl: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  /** Used by scripts/staff.ts on the server. There is no way to create staff over the network. */
  async create(p: { username: string; role: StaffRole; password: string }) {
    if (!/^[a-z0-9._-]{2,40}$/.test(p.username)) throw new Error('Username: 2 to 40 small letters, digits, dots or dashes');
    if (p.password.length < 12) throw new Error('Password: at least 12 characters');
    const id = newId();
    await this.prisma.staffAccount.create({ data: { id, username: p.username, role: p.role, passwordHash: await hashPassword(p.password) } });
    await this.audit.record({ action: 'admin.staff_created', targetType: 'staff', targetId: id, meta: { username: p.username, role: p.role } });
    return id;
  }

  async disable(username: string) {
    const s = await this.prisma.staffAccount.update({ where: { username }, data: { disabledAt: new Date(), sessions: { deleteMany: {} } } });
    await this.audit.record({ action: 'admin.staff_disabled', targetType: 'staff', targetId: s.id, meta: { username } });
  }

  /** Lost phone or password: back to the first sign-in with a new temporary password. */
  async reset(username: string, password: string) {
    if (password.length < 12) throw new Error('Password: at least 12 characters');
    const s = await this.prisma.staffAccount.update({
      where: { username },
      data: { passwordHash: await hashPassword(password), totpEnc: null, totpConfirmedAt: null, lastTotpStep: 0, mustChangePassword: true, disabledAt: null, sessions: { deleteMany: {} } },
    });
    await this.audit.record({ action: 'admin.staff_reset', targetType: 'staff', targetId: s.id, meta: { username } });
  }

  async login(b: AdminLoginInput, ip = 'unknown'): Promise<LoginResult> {
    const tries = `staff:${b.username}:${ip}`;
    await this.rl.enforce(tries, 5, 900);
    await this.rl.enforce(`staff:ip:${ip}`, 30, 3600);
    await this.rl.enforce(`staff:user:${b.username}`, 50, 3600);
    const s = await this.prisma.staffAccount.findUnique({ where: { username: b.username } });
    const passwordOk = await passwordMatches(b.password, s?.passwordHash ?? NOBODY);
    const denied = async () => {
      await this.audit.record({ actorId: s?.id, action: 'admin.login_failed', targetType: 'staff', targetId: s?.id, ip });
      return new AppError('UNAUTHENTICATED', 'Wrong username, password or code');
    };
    if (!s || !passwordOk || s.disabledAt) throw await denied();

    if (!s.totpConfirmedAt && !b.code) {
      const secret = s.totpEnc ? this.crypto.open(s.totpEnc, 'totp') : base32(randomBytes(20));
      if (!s.totpEnc) await this.prisma.staffAccount.update({ where: { id: s.id }, data: { totpEnc: this.crypto.seal(secret, 'totp').enc } });
      return { step: 'enroll', secret, uri: `otpauth://totp/MILA:${encodeURIComponent(s.username)}?secret=${secret}&issuer=MILA` };
    }
    const step = s.totpEnc && b.code ? matchTotpStep(this.crypto.open(s.totpEnc, 'totp'), b.code) : null;
    if (step === null) throw await denied();
    if (s.mustChangePassword && (!b.newPassword || b.newPassword === b.password)) {
      throw new AppError('VALIDATION_FAILED', 'Choose a new password that is different from the temporary one');
    }
    // Conditional, so a code that someone saw being typed can't be used again.
    const used = await this.prisma.staffAccount.updateMany({
      where: { id: s.id, lastTotpStep: { lt: step } },
      data: {
        lastTotpStep: step, totpConfirmedAt: s.totpConfirmedAt ?? new Date(),
        ...(s.mustChangePassword ? { passwordHash: await hashPassword(b.newPassword!), mustChangePassword: false } : {}),
      },
    });
    if (used.count !== 1) throw await denied();
    await this.rl.reset(tries);
    const token = randomBytes(32).toString('base64url');
    await this.prisma.staffSession.create({ data: { id: newId(), staffId: s.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + STAFF_SESSION_HOURS * 3600_000) } });
    await this.audit.record({ actorId: s.id, action: 'admin.login', targetType: 'staff', targetId: s.id, ip });
    return { step: 'done', token, staff: s };
  }

  async session(token: string) {
    const x = await this.prisma.staffSession.findUnique({ where: { tokenHash: sha256(token) }, include: { staff: true } });
    return x && x.expiresAt > new Date() && !x.staff.disabledAt ? x.staff : null;
  }
  async logout(token: string) {
    await this.prisma.staffSession.deleteMany({ where: { tokenHash: sha256(token) } });
  }
}
