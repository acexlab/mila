import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GRIEVANCE_DAYS, INTIMATE_IMAGE_HOURS, type GrievanceDto } from '@mila/shared';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { OutboxService } from '../../infra/outbox.service';
import { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { currentRestriction } from '../safety/restrictions';
import { endLiveSession, OPEN_STATES } from '../live/live-end';

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly redis: RedisService,
    private readonly photoCheck: PhotoCheckService,
  ) {}

  /** S03: status deleted, sessions revoked, hidden, matches ended. Purge job removes data after 30 days. */
  async delete(userId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { status: 'deleted', deletedAt: new Date() } });
      await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.match.updateMany({ where: { status: 'active', OR: [{ userLo: userId }, { userHi: userId }] }, data: { status: 'unmatched', endedAt: new Date() } });
      const open = await tx.liveSession.findMany({ where: { state: { in: [...OPEN_STATES] }, OR: [{ userLo: userId }, { userHi: userId }] } });
      for (const s of open) await endLiveSession(tx, this.outbox, s.id, 'left', userId);
      await tx.pushToken.deleteMany({ where: { userId } });
      await this.audit.record({ actorId: userId, action: 'account.delete_requested', targetType: 'user', targetId: userId }, tx);
    });
    await this.photoCheck.withdraw(userId); // selfies don't wait for the 30-day purge
    await this.redis.client.del(`live:ticket:${userId}`);
  }

  async withdrawConsent(userId: string, doc: 'terms' | 'privacy') {
    await this.prisma.consent.updateMany({ where: { userId, doc, withdrawnAt: null }, data: { withdrawnAt: new Date() } });
    await this.audit.record({ actorId: userId, action: 'consent.withdrawn', targetType: 'user', targetId: userId, meta: { doc } });
    await this.delete(userId);
  }

  /** IT Rules 2021 (as amended in February 2026): complaints are resolved within 7 days, and ones about intimate images within 2 hours. Admins see the due date. */
  async grievance(userId: string, category: string, message: string) {
    const recent = await this.prisma.grievance.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 86400_000) } } });
    if (recent >= 5 && category !== 'intimate_image') throw new AppError('RATE_LIMITED', 'You have sent several requests today. We will reply to those first.');
    const wait = category === 'intimate_image' ? INTIMATE_IMAGE_HOURS * 3600_000 : GRIEVANCE_DAYS * 86400_000;
    const g = await this.prisma.grievance.create({ data: { id: newId(), userId, category, message, dueAt: new Date(Date.now() + wait) } });
    return { id: g.id, status: g.status, dueAt: g.dueAt.toISOString() };
  }

  async grievances(userId: string): Promise<GrievanceDto[]> {
    const rows = await this.prisma.grievance.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 20 });
    return rows.map((g) => ({ id: g.id, category: g.category, message: g.message, status: g.status, dueAt: g.dueAt.toISOString(), createdAt: g.createdAt.toISOString(), response: g.response }));
  }

  /** One appeal per decision. A person who isn't restricted has nothing to appeal. */
  async appeal(userId: string, message: string) {
    const action = await currentRestriction(this.prisma, userId);
    if (!action) throw new AppError('CONFLICT', 'There is no decision to appeal');
    try {
      const a = await this.prisma.appeal.create({ data: { id: newId(), userId, moderationActionId: action.id, message } });
      return { id: a.id, status: a.status };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new AppError('CONFLICT', 'You already appealed this decision');
      throw e;
    }
  }
}
