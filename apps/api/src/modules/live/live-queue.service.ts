import { Injectable } from '@nestjs/common';
import { ageFromBirthDate, applyPlan } from '@mila/shared';
import { AppError, notEligible } from '../../common/errors';
import { AppConfigService } from '../../infra/app-config.service';
import { PlanService } from '../../infra/plan.service';
import { PrismaService } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { RedisService } from '../../infra/redis.service';
import { UsageService } from '../../infra/usage.service';
import { MatchAnswersService } from '../match-answers/match-answers.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { queueKey, ticketKey, timeoutKey, TICKET_TTL_SECONDS, toHash, fromHash, type Ticket } from './tickets';

export type LiveMode = 'audio' | 'chat';

@Injectable()
export class LiveQueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
    private readonly usage: UsageService,
    private readonly rl: RateLimitService,
    private readonly answers: MatchAnswersService,
    private readonly plans: PlanService,
    private readonly photoCheck: PhotoCheckService,
  ) {}

  async modeEnabled(mode: LiveMode, regionId: number): Promise<boolean> {
    const global = await this.config.get(mode === 'audio' ? 'live_audio_enabled' : 'live_chat_enabled');
    if (!global) return false;
    const region = await this.prisma.launchRegion.findUnique({ where: { id: regionId } });
    return !!region && (mode === 'audio' ? region.liveAudioEnabled : region.liveChatEnabled);
  }

  /** BACKEND.md §8 join checks (guards already enforce adult + complete + active + not restricted). */
  async join(userId: string, mode: LiveMode) {
    const me = await this.prisma.profile.findUniqueOrThrow({
      where: { userId },
      include: { city: true, user: { select: { preferences: true, religion: true, interests: { select: { interestId: true } } } } },
    });
    const prefs = me.user.preferences;
    if (!me.city || !prefs || !me.birthDate || !me.gender || !me.intent) throw notEligible('PROFILE_INCOMPLETE');
    const regionId = me.city.launchRegionId;
    if (!(await this.modeEnabled(mode, regionId))) throw new AppError('MODE_DISABLED', 'This mode is taking a short break. Try again soon.');
    const active = await this.prisma.liveParticipant.findFirst({ where: { userId, isActive: true } });
    if (active) throw new AppError('ALREADY_IN_SESSION', "You're already in a session", { details: { sessionId: active.sessionId } });
    const remaining = await this.usage.remaining(userId, mode === 'audio' ? 'audio' : 'chats');
    if (remaining <= 0) throw new AppError('QUOTA_EXCEEDED', "You've used today's sessions. More at midnight.", { reason: mode });
    await this.rl.enforce(`live-join:${userId}`, 20, 3600, 'Too many joins this hour. Take a short break.');

    // One queue at a time: leaving any other mode first.
    await this.leave(userId);
    const t: Ticket = {
      userId, mode, regionId, gender: me.gender, showGenders: prefs.showGenders, age: ageFromBirthDate(me.birthDate.toISOString().slice(0, 10)),
      ageMin: prefs.ageMin, ageMax: prefs.ageMax, intent: me.intent, cityId: me.cityId!,
      filters: applyPlan(prefs, await this.plans.of(userId)), verified: (await this.photoCheck.verifiedAmong([userId])).has(userId), religion: me.user.religion?.religion ?? null,
      interests: me.user.interests.map((i) => i.interestId), match: (await this.answers.scoringProfiles([userId]))(userId), joinedAt: Date.now(),
    };
    await this.redis.client
      .multi()
      .del(timeoutKey(userId))
      .hset(ticketKey(userId), toHash(t))
      .expire(ticketKey(userId), TICKET_TTL_SECONDS)
      .zadd(queueKey(mode, regionId), t.joinedAt, userId)
      .exec();
    return { state: 'queued' as const, mode, joinedAt: new Date(t.joinedAt).toISOString(), heartbeatSeconds: 10, remainingToday: remaining };
  }

  async heartbeat(userId: string) {
    const ok = await this.redis.client.expire(ticketKey(userId), TICKET_TTL_SECONDS);
    return { queued: ok === 1 };
  }

  async leave(userId: string) {
    const h = await this.redis.client.hgetall(ticketKey(userId));
    const t = fromHash(userId, h);
    const m = this.redis.client.multi().del(ticketKey(userId));
    if (t) m.zrem(queueKey(t.mode, t.regionId), userId);
    await m.exec();
  }

  async ticket(userId: string): Promise<Ticket | null> {
    return fromHash(userId, await this.redis.client.hgetall(ticketKey(userId)));
  }
}
