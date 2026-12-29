import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma, type LiveEndReason } from '@prisma/client';
import { ageFromBirthDate, commonGround, filterText, icebreakers, type LiveSessionDto } from '@mila/shared';
import { randomBytes } from 'node:crypto';
import { AppError, notFound } from '../../common/errors';
import { newId, pair } from '../../common/ids';
import { AppConfigService } from '../../infra/app-config.service';
import { OutboxService } from '../../infra/outbox.service';
import { PrismaService } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { RedisService } from '../../infra/redis.service';
import { UsageService } from '../../infra/usage.service';
import { MatchAnswersService } from '../match-answers/match-answers.service';
import { PhotoMapper } from '../photos/photo-mapper';
import { endLiveSession, OPEN_STATES } from './live-end';
import { LIVEKIT, type LiveKitGateway } from './livekit.gateway';
import { LiveQueueService } from './live-queue.service';
import { recentKey, timeoutKey, ticketKey } from './tickets';

const CONNECT_TIMEOUT_MS = 15_000;

@Injectable()
export class LiveSessionsService {
  private readonly log = new Logger('LiveSessions');
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly outbox: OutboxService,
    private readonly usage: UsageService,
    private readonly config: AppConfigService,
    private readonly photos: PhotoMapper,
    private readonly rl: RateLimitService,
    private readonly queue: LiveQueueService,
    private readonly answers: MatchAnswersService,
    @Inject(LIVEKIT) private readonly livekit: LiveKitGateway,
  ) {}

  /** DATABASE.md §4.2. Called by the matcher after the Redis claim. Throws if either user can't start. */
  async create(mode: 'audio' | 'chat', regionId: number, a: string, b: string): Promise<string> {
    const [lo, hi] = pair(a, b);
    const id = newId();
    const chatSeconds = Number(await this.config.get('chat_seconds'));
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.liveSession.create({
        data: {
          id, mode, regionId, userLo: lo, userHi: hi,
          state: mode === 'chat' ? 'active' : 'matched',
          providerRoom: mode === 'audio' ? `r_${randomBytes(12).toString('hex')}` : null,
          startedAt: mode === 'chat' ? now : null,
          endsAt: mode === 'chat' ? new Date(now.getTime() + chatSeconds * 1000) : null,
        },
      });
      // Partial unique index rejects a user who is already in a session.
      await tx.liveParticipant.createMany({ data: [{ sessionId: id, userId: lo }, { sessionId: id, userId: hi }] });
      if (mode === 'chat') {
        await this.usage.consume(tx, lo, 'chats');
        await this.usage.consume(tx, hi, 'chats');
      }
      await this.outbox.write(tx, { type: 'live.matched', to: [lo, hi], data: { sessionId: id, mode }, aggregateId: id });
    });
    await this.redis.client
      .multi()
      .del(ticketKey(a), ticketKey(b))
      .sadd(recentKey(a), b).expire(recentKey(a), 86400)
      .sadd(recentKey(b), a).expire(recentKey(b), 86400)
      .exec();
    if (mode === 'audio') await this.openAudioRoom(id);
    return id;
  }

  private async openAudioRoom(sessionId: string) {
    const s = await this.prisma.liveSession.findUniqueOrThrow({ where: { id: sessionId } });
    try {
      await this.livekit.createRoom(s.providerRoom!);
      await this.prisma.$transaction(async (tx) => {
        const r = await tx.liveSession.updateMany({ where: { id: sessionId, state: 'matched' }, data: { state: 'connecting', version: { increment: 1 } } });
        if (r.count) await this.outbox.write(tx, { type: 'live.connecting', to: [s.userLo, s.userHi], data: { sessionId }, aggregateId: sessionId });
      });
    } catch (e) {
      this.log.warn({ sessionId, err: (e as Error).message }, 'livekit room create failed');
      await this.end(sessionId, 'connect_failed', null);
    }
  }

  async end(sessionId: string, reason: LiveEndReason, by: string | null) {
    const window = Number(await this.config.get('decision_window_seconds'));
    const ended = await this.prisma.$transaction((tx) => endLiveSession(tx, this.outbox, sessionId, reason, by, window));
    if (ended) {
      const s = await this.prisma.liveSession.findUnique({ where: { id: sessionId } });
      if (s?.providerRoom) await this.livekit.deleteRoom(s.providerRoom);
    }
    return ended;
  }

  /** Server-side timers: audio connect timeout and authoritative ends_at. Idempotent; run by the sweeper and on reads. */
  async settle(sessionId: string) {
    const s = await this.prisma.liveSession.findUnique({ where: { id: sessionId } });
    if (!s) return;
    const now = Date.now();
    if (s.state === 'active' && s.endsAt && s.endsAt.getTime() <= now) await this.end(s.id, 'completed', null);
    else if ((s.state === 'matched' || s.state === 'connecting') && s.matchedAt.getTime() + CONNECT_TIMEOUT_MS <= now) await this.end(s.id, 'connect_failed', null);
    else if (s.state === 'ended' && s.decisionDeadline && s.decisionDeadline.getTime() <= now) {
      await this.prisma.liveSession.updateMany({ where: { id: s.id, state: 'ended' }, data: { state: 'decided', version: { increment: 1 } } });
    }
  }

  async sweep() {
    const due = await this.prisma.liveSession.findMany({
      where: {
        OR: [
          { state: 'active', endsAt: { lte: new Date() } },
          { state: { in: ['matched', 'connecting'] }, matchedAt: { lte: new Date(Date.now() - CONNECT_TIMEOUT_MS) } },
          { state: 'ended', decisionDeadline: { lte: new Date() } },
        ],
      },
      select: { id: true },
      take: 200,
    });
    for (const s of due) await this.settle(s.id);
    return due.length;
  }

  private async mine(userId: string, sessionId: string) {
    await this.settle(sessionId);
    const s = await this.prisma.liveSession.findUnique({ where: { id: sessionId }, include: { participants: true, decisions: true } });
    if (!s || (s.userLo !== userId && s.userHi !== userId)) throw notFound('Session not found');
    return { s, other: s.userLo === userId ? s.userHi : s.userLo };
  }

  async dto(userId: string, sessionId: string): Promise<LiveSessionDto> {
    const { s, other } = await this.mine(userId, sessionId);
    const [p, mine, theirs, answersOf] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId: other }, include: { city: true } }),
      this.prisma.userInterest.findMany({ where: { userId }, select: { interestId: true } }),
      this.prisma.userInterest.findMany({ where: { userId: other }, include: { interest: true } }),
      this.answers.publicProfiles([userId, other]),
    ]);
    const myIds = new Set(mine.map((m) => m.interestId));
    // Both said yes, but they had already matched elsewhere (Discover, say): that match is the result, and it has
    // another source. Only then, so a session never tells anyone who their anonymous partner is.
    const bothYes = s.state === 'decided'
      && ((s.participants.length === 2 && s.participants.every((x) => x.liked)) || (s.decisions.length === 2 && s.decisions.every((x) => x.decision === 'continue')));
    const match = s.state === 'decided' || s.state === 'ended' || s.state === 'active'
      ? await this.prisma.match.findFirst({
        where: { status: 'active', ...(bothYes ? { userLo: s.userLo, userHi: s.userHi } : { sourceRef: s.id }) },
      })
      : null;
    return {
      sessionId: s.id,
      mode: s.mode,
      state: s.state,
      endsAt: s.endsAt?.toISOString() ?? null,
      partner: {
        firstName: p?.firstName ?? 'Someone',
        age: p?.birthDate ? ageFromBirthDate(p.birthDate.toISOString().slice(0, 10)) : 0,
        city: p?.city?.name ?? '',
        // Live modes only ever get the server-made blur until there is a match.
        blurredPhotoUrl: await this.photos.blurredFor(other),
        sharedInterests: theirs.filter((t) => myIds.has(t.interestId)).map((t) => t.interest.label),
        commonGround: commonGround(answersOf(userId), answersOf(other)),
        icebreakers: icebreakers(answersOf(userId), answersOf(other)),
      },
      myDecision: s.decisions.find((d) => d.userId === userId)?.decision ?? null,
      matchId: match?.id ?? null,
      ...(match ? { revealedPhotoUrl: await this.photos.firstThumb(other) } : {}),
      endReason: s.endReason === 'completed' ? 'completed' : s.endReason ? 'ended' : null,
      decisionDeadline: s.decisionDeadline?.toISOString() ?? null,
      iLiked: s.participants.find((x) => x.userId === userId)?.liked ?? false,
    };
  }

  /** Polling fallback for the app: what is my live state right now? */
  async current(userId: string) {
    const part = await this.prisma.liveParticipant.findFirst({ where: { userId, isActive: true } });
    if (part) {
      await this.settle(part.sessionId);
      const still = await this.prisma.liveParticipant.findFirst({ where: { userId, sessionId: part.sessionId, isActive: true } });
      if (still) return { state: 'session' as const, session: await this.dto(userId, part.sessionId) };
    }
    const t = await this.queue.ticket(userId);
    if (t) return { state: 'queued' as const, mode: t.mode, joinedAt: new Date(t.joinedAt).toISOString() };
    if (await this.redis.client.get(timeoutKey(userId))) return { state: 'timeout' as const };
    // A session that just ended (decision pending) is still interesting to the app.
    const recent = await this.prisma.liveSession.findFirst({
      where: { OR: [{ userLo: userId }, { userHi: userId }], endedAt: { gte: new Date(Date.now() - 5 * 60_000) } },
      orderBy: { endedAt: 'desc' },
    });
    if (recent) return { state: 'ended' as const, session: await this.dto(userId, recent.id) };
    return { state: 'idle' as const };
  }

  async token(userId: string, sessionId: string) {
    const { s } = await this.mine(userId, sessionId);
    if (s.mode !== 'audio' || !['connecting', 'active'].includes(s.state) || !s.providerRoom) throw new AppError('SESSION_ENDED', 'This call has ended');
    return { url: this.livekit.url, token: await this.livekit.audioToken(s.providerRoom, userId), room: s.providerRoom };
  }

  /** LiveKit webhook: both joined → active, ends_at = now + 60 s, audio quota consumed for both. */
  async onWebhook(e: { event: string; room?: string; identity?: string }) {
    if (!e.room) return;
    const s = await this.prisma.liveSession.findFirst({ where: { providerRoom: e.room } });
    if (!s) return;
    if (e.event === 'participant_joined' && e.identity && [s.userLo, s.userHi].includes(e.identity)) {
      await this.prisma.liveParticipant.updateMany({ where: { sessionId: s.id, userId: e.identity, joinedAt: null }, data: { joinedAt: new Date() } });
      const joined = await this.prisma.liveParticipant.count({ where: { sessionId: s.id, joinedAt: { not: null } } });
      if (joined === 2) await this.startAudio(s.id);
    } else if (e.event === 'participant_left' && e.identity && s.state === 'active') {
      await this.end(s.id, 'left', e.identity);
    } else if (e.event === 'room_finished' && OPEN_STATES.includes(s.state as (typeof OPEN_STATES)[number])) {
      await this.end(s.id, s.state === 'active' ? 'completed' : 'connect_failed', null);
    }
  }

  async startAudio(sessionId: string) {
    const seconds = Number(await this.config.get('audio_seconds'));
    try {
      await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        const endsAt = new Date(now.getTime() + seconds * 1000);
        const r = await tx.liveSession.updateMany({ where: { id: sessionId, state: 'connecting' }, data: { state: 'active', startedAt: now, endsAt, version: { increment: 1 } } });
        if (r.count !== 1) return;
        const s = await tx.liveSession.findUniqueOrThrow({ where: { id: sessionId } });
        await this.usage.consume(tx, s.userLo, 'audio');
        await this.usage.consume(tx, s.userHi, 'audio');
        await this.outbox.write(tx, { type: 'live.started', to: [s.userLo, s.userHi], data: { sessionId, endsAt: endsAt.toISOString() }, aggregateId: sessionId });
      });
    } catch (e) {
      if (e instanceof AppError && e.code === 'QUOTA_EXCEEDED') await this.end(sessionId, 'connect_failed', null);
      else throw e;
    }
  }

  async leave(userId: string, sessionId: string) {
    const { s } = await this.mine(userId, sessionId);
    if (!OPEN_STATES.includes(s.state as (typeof OPEN_STATES)[number])) return { ended: false };
    return { ended: await this.end(s.id, s.state === 'active' ? 'left' : 'connect_failed', userId) };
  }

  async skip(userId: string, sessionId: string) {
    const { s } = await this.mine(userId, sessionId);
    if (s.mode !== 'chat') throw new AppError('VALIDATION_FAILED', 'Skip is for random chat');
    if (s.state !== 'active') throw new AppError('SESSION_ENDED', 'This chat has ended');
    return { ended: await this.end(s.id, 'skipped', userId) };
  }

  /** Random chat early Like. Both liked → match right away. */
  async like(userId: string, sessionId: string) {
    const { s, other } = await this.mine(userId, sessionId);
    if (s.mode !== 'chat') throw new AppError('VALIDATION_FAILED', 'Like is for random chat');
    if (s.state !== 'active') throw new AppError('SESSION_ENDED', 'This chat has ended');
    const matchId = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${sessionId}, 0))`;
      await tx.liveParticipant.update({ where: { sessionId_userId: { sessionId, userId } }, data: { liked: true } });
      const theirs = await tx.liveParticipant.findUniqueOrThrow({ where: { sessionId_userId: { sessionId, userId: other } } });
      if (!theirs.liked) {
        await this.outbox.write(tx, { type: 'live.partner_liked', to: [other], data: { sessionId }, aggregateId: sessionId });
        return null;
      }
      const id = await this.createMatchTx(tx, s.userLo, s.userHi, 'chat', sessionId);
      await tx.liveSession.updateMany({ where: { id: sessionId, state: 'active' }, data: { state: 'decided', endedAt: new Date(), endReason: 'completed', version: { increment: 1 } } });
      await tx.liveParticipant.updateMany({ where: { sessionId, isActive: true }, data: { isActive: false, leftAt: new Date() } });
      await this.outbox.write(tx, { type: 'live.decision_result', to: [s.userLo, s.userHi], data: { sessionId, matched: true, matchId: id }, aggregateId: sessionId });
      return id;
    });
    return { liked: true, matched: !!matchId, matchId };
  }

  private async createMatchTx(tx: Prisma.TransactionClient, lo: string, hi: string, source: 'audio' | 'chat', sessionId: string) {
    const blocked = await tx.block.findFirst({ where: { OR: [{ blockerId: lo, blockedId: hi }, { blockerId: hi, blockedId: lo }] } });
    if (blocked) return null;
    const id = newId();
    const ins = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO matches (id, user_lo, user_hi, source, source_ref, status) VALUES (${id}::uuid, ${lo}::uuid, ${hi}::uuid, ${source}::match_source, ${sessionId}::uuid, 'active')
      ON CONFLICT (user_lo, user_hi) WHERE status = 'active' DO NOTHING RETURNING id`;
    if (ins.length) {
      await this.outbox.write(tx, { type: 'match.created', to: [lo, hi], data: { matchId: id, source }, aggregateId: id });
      return id;
    }
    return (await tx.match.findFirst({ where: { userLo: lo, userHi: hi, status: 'active' } }))?.id ?? null;
  }

  /** L02: one decision per user (PK), only within the window, only after a completed session. */
  async decide(userId: string, sessionId: string, decision: 'continue' | 'pass') {
    const { s } = await this.mine(userId, sessionId);
    if (s.endReason !== 'completed' || !s.decisionDeadline || s.decisionDeadline.getTime() < Date.now() || !['ended'].includes(s.state)) {
      const existing = s.decisions.find((d) => d.userId === userId);
      if (existing) return { decision: existing.decision, matched: null };
      throw new AppError('SESSION_ENDED', 'The time to decide has passed');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${sessionId}, 0))`;
      const mine = await tx.liveDecisionRow.findUnique({ where: { sessionId_userId: { sessionId, userId } } });
      if (mine) return { decision: mine.decision, matched: null }; // can't change your answer
      await tx.liveDecisionRow.create({ data: { sessionId, userId, decision } });
      const all = await tx.liveDecisionRow.findMany({ where: { sessionId } });
      if (all.length < 2) return { decision, matched: null };
      const matched = all.every((d) => d.decision === 'continue');
      const matchId = matched ? await this.createMatchTx(tx, s.userLo, s.userHi, s.mode, sessionId) : null;
      await tx.liveSession.updateMany({ where: { id: sessionId, state: 'ended' }, data: { state: 'decided', version: { increment: 1 } } });
      await this.outbox.write(tx, { type: 'live.decision_result', to: [s.userLo, s.userHi], data: { sessionId, matched: !!matchId, matchId }, aggregateId: sessionId });
      return { decision, matched: !!matchId, matchId };
    });
  }

  // ---------- random chat messages ----------
  async sendChat(userId: string, sessionId: string, clientMsgId: string, body: string) {
    const { s, other } = await this.mine(userId, sessionId);
    if (s.mode !== 'chat' || s.state !== 'active' || (s.endsAt && s.endsAt.getTime() <= Date.now())) throw new AppError('SESSION_ENDED', 'This chat has ended');
    await this.rl.enforce(`livechat:${userId}`, 30, 60, 'Slow down a little');
    const f = filterText(body);
    try {
      const m = await this.prisma.$transaction(async (tx) => {
        const m = await tx.liveChatMessage.create({ data: { id: newId(), sessionId, senderId: userId, clientMsgId, body: f.ok ? f.text : body, filtered: !f.ok } });
        // Filtered messages are kept for moderation but never reach the partner.
        if (f.ok) await this.outbox.write(tx, { type: 'live.chat.message', to: [other], data: { sessionId, id: m.id, body: m.body, at: m.createdAt.toISOString() }, aggregateId: sessionId });
        return m;
      });
      if (!f.ok) throw new AppError('VALIDATION_FAILED', "This message can't be sent", { reason: 'MESSAGE_BLOCKED' });
      return { id: m.id, clientMsgId, body: m.body, fromMe: true, createdAt: m.createdAt.toISOString() };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const m = await this.prisma.liveChatMessage.findUniqueOrThrow({ where: { senderId_clientMsgId: { senderId: userId, clientMsgId } } });
        if (m.filtered) throw new AppError('VALIDATION_FAILED', "This message can't be sent", { reason: 'MESSAGE_BLOCKED' });
        return { id: m.id, clientMsgId, body: m.body, fromMe: true, createdAt: m.createdAt.toISOString() };
      }
      throw e;
    }
  }

  async listChat(userId: string, sessionId: string, after?: string) {
    await this.mine(userId, sessionId);
    const afterDate = after ? new Date(after) : undefined;
    const rows = await this.prisma.liveChatMessage.findMany({
      where: {
        sessionId,
        ...(afterDate && !Number.isNaN(afterDate.getTime()) ? { createdAt: { gt: afterDate } } : {}),
        // The partner's filtered lines are never shown; your own filtered lines aren't either.
        filtered: false,
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    return rows.map((m) => ({ id: m.id, clientMsgId: m.clientMsgId, body: m.body, fromMe: m.senderId === userId, createdAt: m.createdAt.toISOString() }));
  }
}
