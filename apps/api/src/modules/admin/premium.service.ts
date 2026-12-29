import { Injectable } from '@nestjs/common';
import { Prisma, type Membership } from '@prisma/client';
import type { AdminPremiumDto, AdminPremiumInput, PremiumState } from '@mila/shared';
import { AppError, notFound } from '../../common/errors';
import { newId } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { PrismaService, type Tx } from '../../infra/prisma.service';

const DAY = 86400_000;

export function premiumState(m: Pick<Membership, 'endsAt' | 'cancelledAt'> | null | undefined, now = new Date()): PremiumState {
  if (!m) return 'never';
  if (m.endsAt > now) return 'active';
  return m.cancelledAt ? 'cancelled' : 'ended';
}

/**
 * Premium time, added by staff until the app can take payments itself. A payment provider will write the same
 * two tables, so the lists stay the same. Nothing in the app checks premium yet: what it includes is not decided.
 */
@Injectable()
export class PremiumService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async get(userId: string): Promise<AdminPremiumDto> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { membership: { include: { entries: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] } } } } });
    if (!u) throw notFound('User not found');
    const m = u.membership;
    const staff = await this.prisma.staffAccount.findMany({ where: { id: { in: (m?.entries ?? []).map((e) => e.addedBy) } }, select: { id: true, username: true } });
    return {
      state: premiumState(m),
      endsAt: m?.endsAt.toISOString() ?? null,
      history: (m?.entries ?? []).map((e) => ({
        id: e.id, kind: e.kind as 'paid', days: e.days, rupees: e.amountPaise === null ? null : e.amountPaise / 100, reference: e.reference, note: e.note,
        by: staff.find((s) => s.id === e.addedBy)?.username ?? null, createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  private async lockUser(tx: Tx, userId: string) {
    const [u] = await tx.$queryRaw<{ status: string }[]>`SELECT status::text AS status FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    if (!u) throw notFound('User not found');
    return u.status;
  }

  /** New time starts when the time they already have is over. */
  async give(staffId: string, userId: string, b: AdminPremiumInput) {
    try {
      await this.prisma.$transaction(async (tx) => {
        const status = await this.lockUser(tx, userId);
        const before = await tx.membershipEntry.findUnique({ where: { id: b.id } });
        if (before?.userId === userId) return; // the same tap, sent twice
        if (status === 'banned' || status === 'deleted') throw new AppError('CONFLICT', `This account is ${status}`);
        const now = new Date();
        const m = await tx.membership.findUnique({ where: { userId } });
        const from = m && m.endsAt > now ? m.endsAt : now;
        const endsAt = new Date(from.getTime() + b.days * DAY);
        await tx.membership.upsert({ where: { userId }, create: { userId, endsAt }, update: { endsAt, cancelledAt: null } });
        await tx.membershipEntry.create({
          data: {
            id: b.id, userId, kind: b.paid ? 'paid' : 'free', days: b.days, note: b.reason, addedBy: staffId,
            amountPaise: b.paid ? Math.round(b.paid.rupees * 100) : null, reference: b.paid?.reference,
          },
        });
        await this.audit.record({ actorId: staffId, action: 'admin.premium_given', targetType: 'user', targetId: userId, meta: { days: b.days, rupees: b.paid?.rupees ?? null, reason: b.reason } }, tx);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new AppError('CONFLICT', 'This payment reference was already used');
      throw e;
    }
  }

  async cancel(staffId: string, userId: string, reason: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      const now = new Date();
      const r = await tx.membership.updateMany({ where: { userId, endsAt: { gt: now } }, data: { endsAt: now, cancelledAt: now } });
      if (r.count !== 1) throw new AppError('CONFLICT', 'They have no premium to cancel');
      await tx.membershipEntry.create({ data: { id: newId(), userId, kind: 'cancelled', note: reason, addedBy: staffId } });
      await this.audit.record({ actorId: staffId, action: 'admin.premium_cancelled', targetType: 'user', targetId: userId, meta: { reason } }, tx);
    });
  }
}
