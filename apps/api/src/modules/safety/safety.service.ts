import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ReportInput } from '@mila/shared';
import { AppError, notFound } from '../../common/errors';
import { newId, pair } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { OutboxService } from '../../infra/outbox.service';
import { PrismaService, type Tx } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { RedisService } from '../../infra/redis.service';
import { endLiveSession, OPEN_STATES } from '../live/live-end';

@Injectable()
export class SafetyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly rl: RateLimitService,
    private readonly redis: RedisService,
  ) {}

  /** Block: immediate, both directions on every read path; ends matches and any live session between them. */
  async blockTx(tx: Tx, userId: string, targetId: string) {
    await tx.block.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } },
      create: { blockerId: userId, blockedId: targetId },
      update: {},
    });
    const [lo, hi] = pair(userId, targetId);
    await tx.match.updateMany({ where: { userLo: lo, userHi: hi, status: 'active' }, data: { status: 'blocked', endedAt: new Date() } });
    const open = await tx.liveSession.findMany({ where: { userLo: lo, userHi: hi, state: { in: [...OPEN_STATES] } }, select: { id: true } });
    for (const s of open) await endLiveSession(tx, this.outbox, s.id, 'left', userId);
  }

  async block(userId: string, targetId: string) {
    if (userId === targetId) throw new AppError('VALIDATION_FAILED', "You can't block yourself");
    const exists = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!exists) throw notFound('User not found');
    await this.rl.enforce(`block:${userId}`, 100, 3600);
    await this.prisma.$transaction((tx) => this.blockTx(tx, userId, targetId));
    await this.redis.client.del(`discover:${userId}`, `discover:${targetId}`);
  }

  async unblock(userId: string, targetId: string) {
    await this.prisma.block.deleteMany({ where: { blockerId: userId, blockedId: targetId } });
  }

  async list(userId: string) {
    const rows = await this.prisma.block.findMany({ where: { blockerId: userId }, orderBy: { createdAt: 'desc' } });
    const profiles = await this.prisma.profile.findMany({ where: { userId: { in: rows.map((r) => r.blockedId) } }, select: { userId: true, firstName: true } });
    const names = new Map(profiles.map((p) => [p.userId, p.firstName]));
    return rows.map((r) => ({ userId: r.blockedId, firstName: names.get(r.blockedId) ?? 'Someone', blockedAt: r.createdAt.toISOString() }));
  }

  /** A report always also blocks, captures evidence, and runs the auto-moderation rules. */
  /** The other participant of a Live session the caller was in. Never returned to the client. */
  private async livePartner(userId: string, sessionId?: string): Promise<string> {
    const s = sessionId ? await this.prisma.liveSession.findUnique({ where: { id: sessionId }, select: { userLo: true, userHi: true } }) : null;
    if (!s || (s.userLo !== userId && s.userHi !== userId)) throw notFound('Session not found');
    return s.userLo === userId ? s.userHi : s.userLo;
  }

  async report(userId: string, input: ReportInput) {
    const b = { ...input, userId: input.userId ?? (await this.livePartner(userId, input.contextId)) };
    if (userId === b.userId) throw new AppError('VALIDATION_FAILED', "You can't report yourself");
    const target = await this.prisma.user.findUnique({ where: { id: b.userId }, select: { id: true } });
    if (!target) throw notFound('User not found');
    await this.rl.enforce(`report:${userId}`, 20, 86400, 'You have sent a lot of reports today. Our team is reviewing them.');
    const reportId = newId();
    await this.prisma.$transaction(async (tx) => {
      await tx.report.create({
        data: {
          id: reportId, reporterId: userId, reportedId: b.userId, context: b.context, contextId: b.contextId ?? null,
          reason: b.reason, details: b.details, priority: b.reason === 'underage' ? 0 : b.reason === 'sexual_content' || b.reason === 'harassment' ? 2 : 5,
        },
      });
      await this.captureEvidence(tx, reportId, userId, b);
      // End the live session the report came from (end_reason=reported), then block.
      if (b.contextId && (b.context === 'audio' || b.context === 'random_chat')) {
        const s = await tx.liveSession.findUnique({ where: { id: b.contextId } });
        if (s && [s.userLo, s.userHi].includes(userId) && [s.userLo, s.userHi].includes(b.userId)) {
          await endLiveSession(tx, this.outbox, s.id, 'reported', userId);
        }
      }
      await this.blockTx(tx, userId, b.userId);
      if (b.reason === 'underage') {
        // Underage reports restrict Live immediately until a moderator reviews.
        await tx.user.update({ where: { id: b.userId }, data: { liveRestricted: true } });
        await tx.moderationAction.create({ data: { id: newId(), targetUserId: b.userId, reportId, action: 'restrict_live', reason: 'underage report pending review' } });
      }
      await this.autoRules(tx, b.userId, reportId);
      await this.audit.record({ actorId: userId, action: 'report.created', targetType: 'user', targetId: b.userId, meta: { reportId, reason: b.reason, context: b.context } }, tx);
    });
    await this.redis.client.del(`discover:${userId}`);
    return { reportId, blocked: true };
  }

  private async captureEvidence(tx: Tx, reportId: string, reporterId: string, b: ReportInput & { userId: string }) {
    const p = await tx.profile.findUnique({
      where: { userId: b.userId },
      include: { user: { select: { prompts: { include: { prompt: true } } } } },
    });
    await tx.reportEvidence.create({
      data: {
        id: newId(), reportId, kind: 'profile_snapshot',
        snapshot: { firstName: p?.firstName, bio: p?.bio, prompts: p?.user.prompts.map((x) => ({ q: x.prompt.text, a: x.answer })) } as Prisma.InputJsonValue,
      },
    });
    if (b.context === 'random_chat' && b.contextId) {
      const lines = await tx.liveChatMessage.findMany({ where: { sessionId: b.contextId }, orderBy: { createdAt: 'desc' }, take: 50 });
      await tx.reportEvidence.create({
        data: { id: newId(), reportId, kind: 'chat_excerpt', ref: b.contextId, snapshot: lines.reverse().map((l) => ({ from: l.senderId === reporterId ? 'reporter' : 'reported', body: l.body, at: l.createdAt })) as Prisma.InputJsonValue },
      });
    }
    if (b.context === 'match_chat' && b.contextId) {
      const m = await tx.match.findUnique({ where: { id: b.contextId } });
      if (m && [m.userLo, m.userHi].includes(reporterId)) {
        const lines = await tx.message.findMany({ where: { matchId: m.id }, orderBy: { createdAt: 'desc' }, take: 50 });
        await tx.reportEvidence.create({
          data: { id: newId(), reportId, kind: 'chat_excerpt', ref: m.id, snapshot: lines.reverse().map((l) => ({ from: l.senderId === reporterId ? 'reporter' : 'reported', body: l.body, at: l.createdAt })) as Prisma.InputJsonValue },
        });
      }
    }
  }

  /** S02 basics: 3 distinct reporters in 7 days → restrict_live; 5 → restrict_all pending review. */
  private async autoRules(tx: Tx, reportedId: string, reportId: string) {
    const since = new Date(Date.now() - 7 * 86400_000);
    const reporters = await tx.report.findMany({ where: { reportedId, createdAt: { gte: since } }, distinct: ['reporterId'], select: { reporterId: true } });
    const n = reporters.length;
    const u = await tx.user.findUniqueOrThrow({ where: { id: reportedId }, select: { status: true, liveRestricted: true } });
    if (n >= 5 && u.status === 'active') {
      await tx.user.update({ where: { id: reportedId }, data: { status: 'restricted', liveRestricted: true } });
      await tx.moderationAction.create({ data: { id: newId(), targetUserId: reportedId, reportId, action: 'restrict_all', reason: `auto: ${n} reporters in 7 days` } });
      await this.outbox.write(tx, { type: 'account.restricted', to: [reportedId], data: { scope: 'all' } });
    } else if (n >= 3 && !u.liveRestricted) {
      await tx.user.update({ where: { id: reportedId }, data: { liveRestricted: true } });
      await tx.moderationAction.create({ data: { id: newId(), targetUserId: reportedId, reportId, action: 'restrict_live', reason: `auto: ${n} reporters in 7 days` } });
      await this.outbox.write(tx, { type: 'account.restricted', to: [reportedId], data: { scope: 'live' } });
    }
  }
}
