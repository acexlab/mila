import { Injectable } from '@nestjs/common';
import type { ModAction } from '@prisma/client';
import type { AdminActionInput, AdminResolveInput } from '@mila/shared';
import { AppError, notFound } from '../../common/errors';
import { newId } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { OutboxService } from '../../infra/outbox.service';
import { PrismaService, type Tx } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';
import { endLiveSession, OPEN_STATES } from '../live/live-end';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { CompletionService } from '../profiles/completion.service';
import { activeRestrictions, currentRestriction } from '../safety/restrictions';

const OPEN = ['open', 'in_review'] as const;
interface Act {
  action: ModAction;
  reason: string;
  days?: number;
  reportId?: string;
}

/** Decisions by staff. Each one changes the account, records the action and writes audit_events together. */
@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly redis: RedisService,
    private readonly completion: CompletionService,
    private readonly photoCheck: PhotoCheckService,
  ) {}

  async act(staffId: string, userId: string, b: AdminActionInput) {
    await this.prisma.$transaction((tx) => this.apply(tx, staffId, userId, b));
    await this.afterAction(userId, b.action);
  }

  private async apply(tx: Tx, staffId: string, userId: string, a: Act) {
    const [u] = await tx.$queryRaw<{ status: string }[]>`SELECT status::text AS status FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    if (!u) throw notFound('User not found');
    const no = (m: string) => new AppError('CONFLICT', m);
    if (u.status === 'deleted') throw no('This account was deleted');
    if (u.status === 'banned' && a.action !== 'unban') throw no('This account is banned');
    if (a.action === 'unban' && u.status !== 'banned') throw no('This account is not banned');

    const now = new Date();
    const limited = a.action === 'restrict_live' || a.action === 'restrict_all';
    await tx.moderationAction.create({
      data: {
        id: newId(), targetUserId: userId, reportId: a.reportId, moderatorId: staffId, action: a.action, reason: a.reason,
        expiresAt: limited && a.days ? new Date(now.getTime() + a.days * 86400_000) : null,
      },
    });
    if (a.action === 'restrict_live') await tx.user.update({ where: { id: userId }, data: { liveRestricted: true } });
    if (a.action === 'restrict_all') await tx.user.update({ where: { id: userId }, data: { status: 'restricted', liveRestricted: true } });
    if (a.action === 'clear' || a.action === 'unban') await tx.user.update({ where: { id: userId }, data: { status: 'active', liveRestricted: false } });
    if (a.action === 'ban') {
      await tx.user.update({ where: { id: userId }, data: { status: 'banned', liveRestricted: true } });
      await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
      await tx.pushToken.deleteMany({ where: { userId } });
      await tx.match.updateMany({ where: { status: 'active', OR: [{ userLo: userId }, { userHi: userId }] }, data: { status: 'unmatched', endedAt: now } });
      await this.photoCheck.close(tx, userId);
    }
    if (limited || a.action === 'ban') {
      const live = await tx.liveSession.findMany({ where: { state: { in: [...OPEN_STATES] }, OR: [{ userLo: userId }, { userHi: userId }] }, select: { id: true } });
      for (const s of live) await endLiveSession(tx, this.outbox, s.id, 'moderation', null);
    }
    if (a.action !== 'ban' && a.action !== 'unban') await this.outbox.write(tx, { type: 'account.notice', to: [userId], data: {} });
    await this.audit.record({ actorId: staffId, action: `admin.${a.action}`, targetType: 'user', targetId: userId, meta: { reason: a.reason, days: a.days ?? null, reportId: a.reportId ?? null } }, tx);
  }

  private async afterAction(userId: string, action: string) {
    await this.redis.client.del(`live:ticket:${userId}`);
    if (action === 'ban') await this.photoCheck.deleteSelfies(userId);
  }

  async resolveReport(staffId: string, reportId: string, b: AdminResolveInput) {
    const report = await this.prisma.report.findUnique({ where: { id: reportId }, select: { reportedId: true } });
    if (!report) throw notFound('Report not found');
    const userId = report.reportedId;
    const status = b.decision === 'dismiss' || b.decision === 'clear' ? 'dismissed' : 'actioned';
    await this.prisma.$transaction(async (tx) => {
      const data = { status, assignedTo: staffId, resolvedAt: new Date() } as const;
      const r = await tx.report.updateMany({ where: { id: reportId, status: { in: [...OPEN] } }, data });
      if (r.count !== 1) throw new AppError('CONFLICT', 'Someone already closed this report');
      const others = b.closeOthers ? (await tx.report.updateMany({ where: { reportedId: userId, status: { in: [...OPEN] } }, data })).count : 0;
      if (b.decision === 'remove_photo') await this.rejectPhoto(tx, staffId, b.photoId!, b.reason, userId, reportId);
      else if (b.decision !== 'dismiss') await this.apply(tx, staffId, userId, { action: b.decision, reason: b.reason, days: b.days, reportId });
      await this.audit.record({ actorId: staffId, action: 'admin.report_resolved', targetType: 'report', targetId: reportId, meta: { decision: b.decision, reason: b.reason, others } }, tx);
    });
    await this.afterAction(userId, b.decision);
    if (b.decision === 'remove_photo') await this.completion.recompute(userId);
  }

  private async rejectPhoto(tx: Tx, staffId: string, photoId: string, reason: string, ownerId: string, reportId?: string) {
    const r = await tx.profilePhoto.updateMany({ where: { id: photoId, userId: ownerId, state: { not: 'rejected' } }, data: { state: 'rejected', reviewedAt: new Date() } });
    if (r.count !== 1) throw new AppError('CONFLICT', 'That photo is already removed');
    await tx.moderationAction.create({ data: { id: newId(), targetUserId: ownerId, reportId, moderatorId: staffId, action: 'remove_photo', reason } });
    await this.outbox.write(tx, { type: 'account.notice', to: [ownerId], data: {} });
    await this.audit.record({ actorId: staffId, action: 'admin.remove_photo', targetType: 'photo', targetId: photoId, meta: { reason, userId: ownerId } }, tx);
  }

  /** Photos the automatic check was unsure about. */
  async reviewPhoto(staffId: string, photoId: string, decision: 'approve' | 'reject', reason?: string) {
    const p = await this.prisma.profilePhoto.findUnique({ where: { id: photoId }, select: { userId: true, state: true } });
    if (!p) throw notFound('Photo not found');
    if (p.state !== 'pending') throw new AppError('CONFLICT', 'Someone already reviewed this photo');
    await this.prisma.$transaction(async (tx) => {
      if (decision === 'reject') return this.rejectPhoto(tx, staffId, photoId, reason!, p.userId);
      const r = await tx.profilePhoto.updateMany({ where: { id: photoId, state: 'pending', displayKey: { not: null } }, data: { state: 'approved', reviewedAt: new Date() } });
      if (r.count !== 1) throw new AppError('CONFLICT', 'Someone already reviewed this photo');
      await this.audit.record({ actorId: staffId, action: 'admin.photo_approved', targetType: 'photo', targetId: photoId, meta: { userId: p.userId } }, tx);
    });
    await this.completion.recompute(p.userId);
  }

  async decideAppeal(staffId: string, appealId: string, decision: 'upheld' | 'overturned', reason: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.appeal.updateMany({ where: { id: appealId, status: 'open' }, data: { status: decision, decidedBy: staffId, decidedAt: new Date() } });
      if (r.count !== 1) throw new AppError('CONFLICT', 'This appeal is not open');
      const appeal = await tx.appeal.findUniqueOrThrow({ where: { id: appealId } });
      // A newer decision stays in force when an older one is overturned.
      const lifts = decision === 'overturned' && (await currentRestriction(tx, appeal.userId))?.id === appeal.moderationActionId;
      if (lifts) await this.apply(tx, staffId, appeal.userId, { action: 'clear', reason: `appeal: ${reason}` });
      else await this.outbox.write(tx, { type: 'account.notice', to: [appeal.userId], data: {} });
      await this.audit.record({ actorId: staffId, action: 'admin.appeal_decided', targetType: 'appeal', targetId: appealId, meta: { decision, reason, lifted: lifts } }, tx);
    });
  }

  async answerGrievance(staffId: string, id: string, response: string) {
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.grievance.updateMany({ where: { id, status: { not: 'resolved' } }, data: { status: 'resolved', response, handledBy: staffId, resolvedAt: new Date() } });
      if (r.count !== 1) throw new AppError('CONFLICT', 'Someone already answered this');
      const g = await tx.grievance.findUniqueOrThrow({ where: { id }, select: { userId: true } });
      await this.outbox.write(tx, { type: 'account.notice', to: [g.userId], data: {} });
      await this.audit.record({ actorId: staffId, action: 'admin.grievance_answered', targetType: 'grievance', targetId: id }, tx);
    });
  }

  /** Worker loop: ends restrictions whose time is up. */
  async liftExpired(now = new Date()): Promise<number> {
    const users = await this.prisma.user.findMany({ where: { OR: [{ status: 'restricted' }, { status: 'active', liveRestricted: true }] }, select: { id: true } });
    const expired = await this.prisma.moderationAction.findMany({
      where: { targetUserId: { in: users.map((u) => u.id) }, action: { in: ['restrict_live', 'restrict_all'] }, expiresAt: { lte: now } },
      distinct: ['targetUserId'], select: { targetUserId: true },
    });
    let lifted = 0;
    for (const { targetUserId: id } of expired) {
      lifted += await this.prisma.$transaction(async (tx) => {
        const [u] = await tx.$queryRaw<{ status: string; live: boolean }[]>`SELECT status::text AS status, live_restricted AS live FROM users WHERE id = ${id}::uuid FOR UPDATE`;
        const left = await activeRestrictions(tx, id, now);
        const status = left.some((a) => a.action === 'restrict_all') ? 'restricted' : 'active';
        const live = left.length > 0;
        if (!u || !['active', 'restricted'].includes(u.status) || (u.status === status && u.live === live)) return 0;
        await tx.user.update({ where: { id }, data: { status, liveRestricted: live } });
        await this.outbox.write(tx, { type: 'account.notice', to: [id], data: {} });
        await this.audit.record({ action: 'moderation.expired', targetType: 'user', targetId: id }, tx);
        return 1;
      });
    }
    return lifted;
  }
}
