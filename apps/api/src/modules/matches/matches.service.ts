import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ageFromBirthDate, commonGround, filterText, icebreakers, type MatchSummaryDto, type MessageDto, type SendMessageInput } from '@mila/shared';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { OutboxService } from '../../infra/outbox.service';
import { PrismaService } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { MatchAnswersService } from '../match-answers/match-answers.service';
import { PhotoMapper } from '../photos/photo-mapper';

const FILTERED_MESSAGES = 20;
const gone = () => new AppError('NOT_FOUND', 'This conversation is no longer available');

@Injectable()
export class MatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: PhotoMapper,
    private readonly outbox: OutboxService,
    private readonly rl: RateLimitService,
    private readonly answers: MatchAnswersService,
  ) {}

  /** Active match the user belongs to, with no block either way. Otherwise a generic NOT_FOUND. */
  private async activeMatch(userId: string, matchId: string) {
    const m = await this.prisma.match.findFirst({ where: { id: matchId, status: 'active', OR: [{ userLo: userId }, { userHi: userId }] } });
    if (!m) throw gone();
    const other = m.userLo === userId ? m.userHi : m.userLo;
    const blocked = await this.prisma.block.findFirst({
      where: { OR: [{ blockerId: userId, blockedId: other }, { blockerId: other, blockedId: userId }] },
    });
    if (blocked) throw gone();
    return { match: m, other };
  }

  async list(userId: string): Promise<MatchSummaryDto[]> {
    const rows = await this.prisma.match.findMany({
      where: { status: 'active', OR: [{ userLo: userId }, { userHi: userId }] },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    const others = rows.map((m) => (m.userLo === userId ? m.userHi : m.userLo));
    const [profiles, blocks, unread, answersOf] = await Promise.all([
      this.prisma.profile.findMany({ where: { userId: { in: others } } }),
      this.prisma.block.findMany({ where: { OR: [{ blockerId: userId, blockedId: { in: others } }, { blockedId: userId, blockerId: { in: others } }] } }),
      this.prisma.message.groupBy({
        by: ['matchId'],
        where: { matchId: { in: rows.map((r) => r.id) }, senderId: { not: userId }, readAt: null },
        _count: { _all: true },
      }),
      this.answers.publicProfiles([userId, ...others]),
    ]);
    const blockedIds = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]));
    const pMap = new Map(profiles.map((p) => [p.userId, p]));
    const uMap = new Map(unread.map((u) => [u.matchId, u._count._all]));
    const out: MatchSummaryDto[] = [];
    for (const [i, m] of rows.entries()) {
      const other = others[i]!;
      const p = pMap.get(other);
      if (blockedIds.has(other) || !p?.firstName || !p.birthDate) continue;
      const last = m.messages[0];
      out.push({
        matchId: m.id,
        source: m.source,
        createdAt: m.createdAt.toISOString(),
        partner: { userId: other, firstName: p.firstName, age: ageFromBirthDate(p.birthDate.toISOString().slice(0, 10)), photoUrl: await this.photos.firstThumb(other) },
        lastMessage: last ? { body: last.body, fromMe: last.senderId === userId, at: last.createdAt.toISOString() } : null,
        unread: uMap.get(m.id) ?? 0,
        commonGround: commonGround(answersOf(userId), answersOf(other)),
        icebreakers: icebreakers(answersOf(userId), answersOf(other)),
      });
    }
    return out.sort((a, b) => (b.lastMessage?.at ?? b.createdAt).localeCompare(a.lastMessage?.at ?? a.createdAt));
  }

  private dto(userId: string, m: { id: string; clientMsgId: string; senderId: string; body: string; status: string; createdAt: Date }): MessageDto {
    return { id: m.id, clientMsgId: m.clientMsgId, fromMe: m.senderId === userId, body: m.body, status: m.status, createdAt: m.createdAt.toISOString() };
  }

  async messages(userId: string, matchId: string, cursor?: string) {
    await this.activeMatch(userId, matchId);
    const before = cursor ? new Date(Buffer.from(cursor, 'base64url').toString()) : undefined;
    const rows = await this.prisma.message.findMany({
      where: { matchId, status: { not: 'removed' }, ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const next = rows.length === 50 ? Buffer.from(rows[rows.length - 1]!.createdAt.toISOString()).toString('base64url') : null;
    return { messages: rows.reverse().map((m) => this.dto(userId, m)), nextCursor: next };
  }

  /** Idempotent by (sender, clientMsgId). First 20 messages of a match go through the text filter. */
  async send(userId: string, matchId: string, b: SendMessageInput) {
    const { other } = await this.activeMatch(userId, matchId);
    await this.rl.enforce(`msg:${userId}`, 60, 60, 'You are sending messages too fast');
    const existing = await this.prisma.message.findUnique({ where: { senderId_clientMsgId: { senderId: userId, clientMsgId: b.clientMsgId } } });
    if (existing) return this.dto(userId, existing);
    let body = b.body;
    const count = await this.prisma.message.count({ where: { matchId } });
    if (count < FILTERED_MESSAGES) {
      const f = filterText(body);
      if (!f.ok) throw new AppError('VALIDATION_FAILED', "This message can't be sent", { reason: 'MESSAGE_BLOCKED' });
      body = f.text;
    }
    try {
      const msg = await this.prisma.$transaction(async (tx) => {
        const m = await tx.message.create({ data: { id: newId(), matchId, senderId: userId, clientMsgId: b.clientMsgId, body } });
        await this.outbox.write(tx, { type: 'chat.message', to: [other], data: { matchId, messageId: m.id }, aggregateId: matchId });
        return m;
      });
      return this.dto(userId, msg);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const m = await this.prisma.message.findUniqueOrThrow({ where: { senderId_clientMsgId: { senderId: userId, clientMsgId: b.clientMsgId } } });
        return this.dto(userId, m);
      }
      throw e;
    }
  }

  async read(userId: string, matchId: string) {
    const { other } = await this.activeMatch(userId, matchId);
    const r = await this.prisma.$transaction(async (tx) => {
      const r = await tx.message.updateMany({ where: { matchId, senderId: other, readAt: null }, data: { readAt: new Date(), status: 'read' } });
      if (r.count) await this.outbox.write(tx, { type: 'chat.read', to: [other], data: { matchId }, aggregateId: matchId });
      return r;
    });
    return { read: r.count };
  }

  async unmatch(userId: string, matchId: string) {
    const { other } = await this.activeMatch(userId, matchId);
    await this.prisma.$transaction(async (tx) => {
      await tx.match.update({ where: { id: matchId }, data: { status: 'unmatched', endedAt: new Date() } });
      await this.outbox.write(tx, { type: 'match.ended', to: [other], data: { matchId }, aggregateId: matchId });
    });
  }
}
