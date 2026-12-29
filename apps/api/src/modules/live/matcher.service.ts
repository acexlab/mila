import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../infra/prisma.service';
import { RealtimeBus } from '../../infra/realtime-bus.service';
import { RedisService } from '../../infra/redis.service';
import { LiveQueueService } from './live-queue.service';
import { LiveSessionsService } from './live-sessions.service';
import {
  CLAIM_LUA, compatible, fromHash, pairScore, queueKey, QUEUE_TIMEOUT_MS, recentKey, ticketKey, timeoutKey, type Ticket,
} from './tickets';

/** BACKEND.md §8 matcher. One leader per mode+region via a Redis lock; safe to run in many workers. */
@Injectable()
export class MatcherService {
  private readonly log = new Logger('Matcher');
  private readonly instance = randomUUID();
  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly sessions: LiveSessionsService,
    private readonly queue: LiveQueueService,
    private readonly bus: RealtimeBus,
  ) {}

  private async lead(mode: string, regionId: number): Promise<boolean> {
    const key = `live:lock:${mode}:${regionId}`;
    const got = await this.redis.client.set(key, this.instance, 'PX', 3000, 'NX');
    if (got) return true;
    if ((await this.redis.client.get(key)) === this.instance) {
      await this.redis.client.pexpire(key, 3000);
      return true;
    }
    return false;
  }

  async tickAll(now = Date.now()) {
    const regions = await this.prisma.launchRegion.findMany({ select: { id: true } });
    let sessions = 0;
    for (const r of regions) for (const mode of ['audio', 'chat'] as const) sessions += await this.tick(mode, r.id, now);
    return sessions;
  }

  async tick(mode: 'audio' | 'chat', regionId: number, now = Date.now()): Promise<number> {
    if (!(await this.lead(mode, regionId))) return 0;
    const qk = queueKey(mode, regionId);
    if (!(await this.queue.modeEnabled(mode, regionId))) {
      // Kill switch: drain the queue; active sessions finish normally.
      const ids = await this.redis.client.zrange(qk, 0, -1);
      for (const id of ids) {
        await this.redis.client.multi().zrem(qk, id).del(ticketKey(id)).exec();
        await this.bus.emit([id], 'live.ended', { reason: 'kill_switch' });
      }
      return 0;
    }
    const ids = await this.redis.client.zrange(qk, 0, 199);
    if (ids.length === 0) return 0;
    const pipe = this.redis.client.pipeline();
    ids.forEach((id) => pipe.hgetall(ticketKey(id)));
    const res = (await pipe.exec()) ?? [];
    const waiting: Ticket[] = [];
    for (const [i, id] of ids.entries()) {
      const t = fromHash(id, (res[i]?.[1] ?? {}) as Record<string, string>);
      if (!t) {
        await this.redis.client.zrem(qk, id); // heartbeat stopped
      } else if (now - t.joinedAt > QUEUE_TIMEOUT_MS) {
        await this.redis.client.multi().zrem(qk, id).del(ticketKey(id)).set(timeoutKey(id), '1', 'EX', 60).exec();
        await this.bus.emit([id], 'live.ended', { reason: 'timeout' });
      } else waiting.push(t);
    }
    if (waiting.length < 2) return 0;

    const wids = waiting.map((t) => t.userId);
    const [blocks, reports, matches] = await Promise.all([
      this.prisma.block.findMany({ where: { blockerId: { in: wids }, blockedId: { in: wids } }, select: { blockerId: true, blockedId: true } }),
      this.prisma.report.findMany({ where: { reporterId: { in: wids }, reportedId: { in: wids } }, select: { reporterId: true, reportedId: true } }),
      // Live is for meeting someone new: people who already have a match can talk there.
      this.prisma.match.findMany({ where: { status: 'active', userLo: { in: wids }, userHi: { in: wids } }, select: { userLo: true, userHi: true } }),
    ]);
    const banned = new Set<string>();
    const k = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    blocks.forEach((b) => banned.add(k(b.blockerId, b.blockedId)));
    reports.forEach((r) => banned.add(k(r.reporterId, r.reportedId)));
    matches.forEach((m) => banned.add(k(m.userLo, m.userHi)));
    const rp = this.redis.client.pipeline();
    wids.forEach((id) => rp.smembers(recentKey(id)));
    const recent = ((await rp.exec()) ?? []).map((r) => new Set((r?.[1] ?? []) as string[]));
    wids.forEach((id, i) => recent[i]!.forEach((o) => banned.add(k(id, o))));

    const paired = new Set<string>();
    let created = 0;
    for (const a of waiting) {
      if (paired.has(a.userId)) continue;
      let best: Ticket | null = null;
      let bestScore = -1;
      for (const b of waiting) {
        if (b.userId === a.userId || paired.has(b.userId) || banned.has(k(a.userId, b.userId))) continue;
        if (!compatible(a, b, now)) continue;
        const sc = pairScore(a, b, now);
        if (sc > bestScore) {
          best = b;
          bestScore = sc;
        }
      }
      if (!best) continue;
      const claimed = await this.redis.client.eval(CLAIM_LUA, 1, qk, a.userId, best.userId);
      if (claimed !== 1) continue;
      paired.add(a.userId);
      paired.add(best.userId);
      try {
        await this.sessions.create(mode, regionId, a.userId, best.userId);
        created++;
      } catch (e) {
        this.log.warn({ err: (e as Error).message }, 'session create failed; re-queueing');
        // Put back whoever still has a live ticket (e.g. the other user may already be in a session).
        for (const t of [a, best]) {
          const active = await this.prisma.liveParticipant.findFirst({ where: { userId: t.userId, isActive: true } });
          if (!active && (await this.redis.client.exists(ticketKey(t.userId)))) await this.redis.client.zadd(qk, t.joinedAt, t.userId);
        }
      }
    }
    return created;
  }
}
