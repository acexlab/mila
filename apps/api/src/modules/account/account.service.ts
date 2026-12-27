import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { OutboxService } from '../../infra/outbox.service';
import { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';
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

  /** DPDP: grievances get a 30-day due date and show up for admins. */
  async grievance(userId: string, category: string, message: string) {
    const recent = await this.prisma.grievance.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 86400_000) } } });
    if (recent >= 5) throw new AppError('RATE_LIMITED', 'You have sent several requests today. We will reply to those first.');
    const g = await this.prisma.grievance.create({ data: { id: newId(), userId, category, message, dueAt: new Date(Date.now() + 30 * 86400_000) } });
    return { id: g.id, status: g.status, dueAt: g.dueAt.toISOString() };
  }
}
