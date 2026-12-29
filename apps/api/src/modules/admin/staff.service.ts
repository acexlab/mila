import { Injectable } from '@nestjs/common';
import { Prisma, type StaffAccount } from '@prisma/client';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { AdminLoginInput, AdminStaffChangeInput, AdminStaffCreateInput, AdminStaffRow, StaffRole } from '@mila/shared';
import { AppError, notFound } from '../../common/errors';
import { newId } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { PhoneCryptoService } from '../../infra/phone-crypto.service';
import { PrismaService, type Tx } from '../../infra/prisma.service';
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
export const temporaryPassword = () => randomBytes(12).toString('base64url');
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

  /** From scripts/staff.ts on the server (no actor), or by a super admin on the website. */
  async create(p: { username: string; role: StaffRole; password: string }, actorId?: string, tx: Tx = this.prisma) {
    if (!/^[a-z0-9._-]{2,40}$/.test(p.username)) throw new Error('Username: 2 to 40 small letters, digits, dots or dashes');
    if (p.password.length < 12) throw new Error('Password: at least 12 characters');
    const id = newId();
    await tx.staffAccount.create({ data: { id, username: p.username, role: p.role, passwordHash: await hashPassword(p.password) } });
    await this.audit.record({ actorId, action: 'admin.staff_created', targetType: 'staff', targetId: id, meta: { username: p.username, role: p.role } }, tx);
    return id;
  }

  async disable(username: string, actorId?: string, tx: Tx = this.prisma) {
    const s = await tx.staffAccount.update({ where: { username }, data: { disabledAt: new Date(), sessions: { deleteMany: {} } } });
    await this.audit.record({ actorId, action: 'admin.staff_disabled', targetType: 'staff', targetId: s.id, meta: { username } }, tx);
  }

  /** Lost phone or password: back to the first sign-in with a new temporary password. */
  async reset(username: string, password: string, actorId?: string, tx: Tx = this.prisma) {
    if (password.length < 12) throw new Error('Password: at least 12 characters');
    const s = await tx.staffAccount.update({
      where: { username },
      data: { passwordHash: await hashPassword(password), totpEnc: null, totpConfirmedAt: null, lastTotpStep: 0, mustChangePassword: true, disabledAt: null, sessions: { deleteMany: {} } },
    });
    await this.audit.record({ actorId, action: 'admin.staff_reset', targetType: 'staff', targetId: s.id, meta: { username } }, tx);
  }

  async setRole(username: string, role: StaffRole, actorId?: string, tx: Tx = this.prisma) {
    const { role: from } = await tx.staffAccount.findUniqueOrThrow({ where: { username }, select: { role: true } });
    const s = await tx.staffAccount.update({ where: { username }, data: { role, sessions: { deleteMany: {} } } });
    await this.audit.record({ actorId, action: 'admin.staff_role_changed', targetType: 'staff', targetId: s.id, meta: { username, from, to: role } }, tx);
  }

  async list(me: string): Promise<AdminStaffRow[]> {
    const rows = await this.prisma.staffAccount.findMany({ orderBy: { createdAt: 'asc' } });
    const logins = await this.prisma.auditEvent.groupBy({ by: ['actorId'], where: { action: 'admin.login', actorId: { in: rows.map((r) => r.id) } }, _max: { createdAt: true } });
    const last = new Map(logins.map((l) => [l.actorId, l._max.createdAt]));
    return rows.map((r) => ({
      id: r.id, username: r.username, role: r.role as StaffRole, status: r.disabledAt ? 'disabled' : r.mustChangePassword ? 'invited' : 'active',
      createdAt: r.createdAt.toISOString(), lastSignInAt: last.get(r.id)?.toISOString() ?? null, you: r.id === me,
    }));
  }

  /** A fresh authenticator code from someone who is already signed in. */
  private async confirm(actor: StaffAccount, code: string) {
    const tries = `staff:confirm:${actor.id}`;
    await this.rl.enforce(tries, 5, 900);
    const step = actor.totpEnc ? matchTotpStep(this.crypto.open(actor.totpEnc, 'totp'), code) : null;
    const used = step === null ? 0 : (await this.prisma.staffAccount.updateMany({ where: { id: actor.id, lastTotpStep: { lt: step } }, data: { lastTotpStep: step } })).count;
    if (used !== 1) throw new AppError('VALIDATION_FAILED', 'That code is wrong or was used already. Wait for the next one in your authenticator app.');
    await this.rl.reset(tries);
  }

  /** Staff changes run one at a time, and only while the person making them is still a super admin. */
  private async asSuperAdmin<T>(actor: StaffAccount, fn: (tx: Tx) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      const supers = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM staff_accounts WHERE role = 'super_admin' AND disabled_at IS NULL ORDER BY id FOR UPDATE`;
      if (!supers.some((s) => s.id === actor.id)) throw new AppError('FORBIDDEN', 'Only a super admin can do this');
      return fn(tx);
    });
  }

  async invite(actor: StaffAccount, b: AdminStaffCreateInput) {
    await this.confirm(actor, b.code);
    const password = temporaryPassword();
    try {
      await this.asSuperAdmin(actor, (tx) => this.create({ username: b.username, role: b.role, password }, actor.id, tx));
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new AppError('CONFLICT', 'Someone already has this username');
      throw e;
    }
    return { username: b.username, password };
  }

  /** Nobody changes their own account, so there is always a super admin left. */
  async change(actor: StaffAccount, id: string, b: AdminStaffChangeInput): Promise<{ username: string; password: string | null }> {
    if (id === actor.id) throw new AppError('CONFLICT', "You can't change your own account. Ask another super admin.");
    const s = await this.prisma.staffAccount.findUnique({ where: { id }, select: { username: true } });
    if (!s) throw notFound('No such staff account');
    await this.confirm(actor, b.code);
    const password = b.action === 'reset' ? temporaryPassword() : null;
    await this.asSuperAdmin(actor, async (tx) => {
      if (b.action === 'role') await this.setRole(s.username, b.role, actor.id, tx);
      else if (b.action === 'disable') await this.disable(s.username, actor.id, tx);
      else await this.reset(s.username, password!, actor.id, tx);
    });
    return { username: s.username, password };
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
