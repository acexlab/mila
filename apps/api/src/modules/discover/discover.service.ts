import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { affinity, UNDO_WINDOW_SECONDS, type SwipeInput } from '@mila/shared';
import { AppError, notFound } from '../../common/errors';
import { newId, pair } from '../../common/ids';
import { AppConfigService } from '../../infra/app-config.service';
import { OutboxService } from '../../infra/outbox.service';
import { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';
import { UsageService } from '../../infra/usage.service';
import { MatchAnswersService } from '../match-answers/match-answers.service';
import { ProfileCards } from './profile-cards';

const PAGE = 20;
const CACHE_TTL = 3600;
const FEED = 500;
/** The sign-up answers are the largest single part of the score: up to 100, and 50 when we know nothing. */
const AFFINITY_POINTS = 100;
/** Only filters the person's plan includes count: 1 is Premium, 2 is Super Premium (see FILTERS in shared). */
const PLAN_SQL = (user: string) => `COALESCE((SELECT CASE WHEN m.super_ends_at > now() THEN 2 WHEN m.ends_at > now() THEN 1 ELSE 0 END FROM memberships m WHERE m.user_id = ${user}), 0)`;
/** One person's plan filters (`f`, with their id and `plan`) against another person (`p`, with `user_id`, `city_id`, `intent`). */
const PASSES_SQL = (f: string, fUser: string, p: string) => `(
    (${f}.plan < 1 OR (
      (cardinality(${f}.city_ids) = 0 OR ${p}.city_id = ANY(${f}.city_ids))
      AND (cardinality(${f}.intents) = 0 OR ${p}.intent = ANY(${f}.intents))
      AND (cardinality(${f}.interest_ids) = 0 OR EXISTS (SELECT 1 FROM user_interests ui WHERE ui.user_id = ${p}.user_id AND ui.interest_id = ANY(${f}.interest_ids)))
      AND (NOT ${f}.verified_only OR (SELECT bool_and(ph.verified_at IS NOT NULL) FROM profile_photos ph WHERE ph.user_id = ${p}.user_id AND ph.state = 'approved'))))
    AND (${f}.plan < 2 OR (
      (cardinality(${f}.religions) = 0 OR EXISTS (SELECT 1 FROM religion_answers r WHERE r.user_id = ${p}.user_id AND r.religion = ANY(${f}.religions)))
      AND NOT EXISTS (
        SELECT 1 FROM match_answers mine WHERE mine.user_id = ${fUser} AND mine.question_id = ANY(${f}.same_answers)
          AND NOT EXISTS (SELECT 1 FROM match_answers t WHERE t.user_id = ${p}.user_id AND t.question_id = mine.question_id AND t.option_ids && mine.option_ids)))))`;
const AGE_SQL = (col: string) => `date_part('year', age((now() AT TIME ZONE 'Asia/Kolkata')::date, ${col}))::int`;

/**
 * Hard filters (both directions) + rule-based score, computed in SQL (BACKEND.md §7). `rank` then adds
 * how well the sign-up answers fit.
 * Shared by Discover; the live matcher uses the same eligibility rules from Redis tickets.
 */
export const CANDIDATES_SQL = `
WITH me AS (
  SELECT u.id, u.id AS user_id, p.gender, p.intent, p.city_id, c.launch_region_id AS region_id, ${AGE_SQL('p.birth_date')} AS age,
         pr.show_genders, pr.age_min, pr.age_max, pr.intents, pr.city_ids, pr.interest_ids, pr.verified_only, pr.religions, pr.same_answers,
         ${PLAN_SQL('u.id')} AS plan
  FROM users u JOIN profiles p ON p.user_id = u.id JOIN preferences pr ON pr.user_id = u.id JOIN cities c ON c.id = p.city_id
  WHERE u.id = $1::uuid
),
my_interests AS (SELECT interest_id FROM user_interests WHERE user_id = $1::uuid)
SELECT cand.id,
  ( CASE WHEN cp.intent = me.intent THEN 25 WHEN cp.intent = 'figuring_it_out' OR me.intent = 'figuring_it_out' THEN 10 ELSE 0 END
  + LEAST(24, 8 * (SELECT count(*) FROM user_interests ui WHERE ui.user_id = cand.id AND ui.interest_id IN (SELECT interest_id FROM my_interests)))
  + CASE WHEN cand.last_active_at > now() - interval '24 hours' THEN 20 WHEN cand.last_active_at > now() - interval '7 days' THEN 10 ELSE 0 END
  + CASE WHEN (SELECT count(*) FROM profile_photos ph WHERE ph.user_id = cand.id AND ph.state = 'approved') >= 4 THEN 6 ELSE 0 END
  + CASE WHEN cand.created_at > now() - interval '7 days' THEN 10 ELSE 0 END
  + CASE WHEN EXISTS (SELECT 1 FROM swipes s WHERE s.actor_id = cand.id AND s.target_id = me.id AND s.action = 'like') THEN 15 ELSE 0 END
  + (random() * 5)
  )::float AS score
FROM me
JOIN users cand ON cand.id <> me.id AND cand.status = 'active'
JOIN profiles cp ON cp.user_id = cand.id AND cp.completed_at IS NOT NULL
JOIN (SELECT pr.*, ${PLAN_SQL('pr.user_id')} AS plan FROM preferences pr) cpr ON cpr.user_id = cand.id AND cpr.paused = false
JOIN cities cc ON cc.id = cp.city_id AND cc.launch_region_id = me.region_id
WHERE EXISTS (SELECT 1 FROM age_verifications av WHERE av.user_id = cand.id AND av.status = 'passed')
  AND (SELECT count(*) FROM profile_photos ph WHERE ph.user_id = cand.id AND ph.state = 'approved') >= 2
  AND cp.gender = ANY(me.show_genders) AND me.gender = ANY(cpr.show_genders)
  AND ${AGE_SQL('cp.birth_date')} BETWEEN me.age_min AND me.age_max
  AND me.age BETWEEN cpr.age_min AND cpr.age_max
  AND ${PASSES_SQL('me', 'me.id', 'cp')}
  AND ${PASSES_SQL('cpr', 'cpr.user_id', 'me')}
  AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.actor_id = me.id AND s.target_id = cand.id)
  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = me.id AND b.blocked_id = cand.id) OR (b.blocker_id = cand.id AND b.blocked_id = me.id))
  AND NOT EXISTS (SELECT 1 FROM matches m WHERE m.status = 'active' AND m.user_lo = LEAST(me.id, cand.id) AND m.user_hi = GREATEST(me.id, cand.id))
ORDER BY score DESC, cand.id
LIMIT 1500`;

@Injectable()
export class DiscoverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly usage: UsageService,
    private readonly outbox: OutboxService,
    private readonly config: AppConfigService,
    private readonly cards: ProfileCards,
    private readonly answers: MatchAnswersService,
  ) {}

  private async assertEnabled() {
    if (!(await this.config.get('discover_enabled'))) throw new AppError('MODE_DISABLED', 'Discover is taking a short break');
  }

  private async rank(userId: string): Promise<string[]> {
    const rows = await this.prisma.$queryRawUnsafe<{ id: string; score: number }[]>(CANDIDATES_SQL, userId);
    const of = await this.answers.scoringProfiles([userId, ...rows.map((r) => r.id)]);
    const me = of(userId);
    return rows
      .map((r) => ({ id: r.id, score: r.score + AFFINITY_POINTS * affinity(me, of(r.id)) }))
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, FEED)
      .map((r) => r.id);
  }

  async candidates(userId: string, cursor?: string) {
    await this.assertEnabled();
    const key = `discover:${userId}`;
    let offset = 0;
    let ids: string[] | null = null;
    if (cursor) {
      const n = Number(Buffer.from(cursor, 'base64url').toString());
      if (Number.isInteger(n) && n >= 0) offset = n;
      const cached = await this.redis.client.get(key);
      ids = cached ? (JSON.parse(cached) as string[]) : null;
      if (!ids) offset = 0;
    }
    if (!ids) {
      ids = await this.rank(userId);
      await this.redis.client.set(key, JSON.stringify(ids), 'EX', CACHE_TTL);
    }
    const slice = ids.slice(offset, offset + PAGE);
    // Re-check what can change after caching: new swipes, blocks, matches, paused/banned users.
    const stillOk = await this.prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT u.id FROM users u JOIN preferences pr ON pr.user_id = u.id
       WHERE u.id = ANY($2::uuid[]) AND u.status = 'active' AND pr.paused = false
         AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.actor_id = $1::uuid AND s.target_id = u.id)
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1::uuid AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = $1::uuid))`,
      userId,
      slice,
    );
    const ok = new Set(stillOk.map((r) => r.id));
    const profiles = await this.cards.build(userId, slice.filter((id) => ok.has(id)));
    const next = offset + PAGE < ids.length ? Buffer.from(String(offset + PAGE)).toString('base64url') : null;
    return { profiles, nextCursor: next, limits: await this.usage.limits(userId) };
  }

  /** DATABASE.md §4.1. Exactly one match for simultaneous mutual likes; quota consumed once per Idempotency-Key. */
  async swipe(userId: string, b: SwipeInput) {
    await this.assertEnabled();
    if (b.targetId === userId) throw new AppError('VALIDATION_FAILED', "You can't swipe on yourself");
    const target = await this.prisma.user.findFirst({ where: { id: b.targetId, status: { in: ['active', 'paused'] } }, select: { id: true } });
    if (!target) throw notFound('Profile not found');
    const result = await this.prisma.$transaction(
      async (tx) => {
        // Serialize swipes within a pair so simultaneous mutual likes can't both miss each other.
        const [plo, phi] = pair(userId, b.targetId);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${plo + phi}, 0))`;
        await this.usage.consume(tx, userId, 'swipes');
        const swipeId = newId();
        try {
          await tx.swipe.create({ data: { id: swipeId, actorId: userId, targetId: b.targetId, action: b.action } });
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
            throw new AppError('CONFLICT', 'You already decided on this profile');
          }
          throw e;
        }
        let matchId: string | null = null;
        if (b.action === 'like') {
          const reciprocal = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM swipes WHERE actor_id = ${b.targetId}::uuid AND target_id = ${userId}::uuid AND action = 'like' AND undone_at IS NULL`;
          const blocked = await tx.block.findFirst({
            where: { OR: [{ blockerId: userId, blockedId: b.targetId }, { blockerId: b.targetId, blockedId: userId }] },
          });
          if (reciprocal.length && !blocked) {
            const [lo, hi] = pair(userId, b.targetId);
            const id = newId();
            const inserted = await tx.$queryRaw<{ id: string }[]>`
              INSERT INTO matches (id, user_lo, user_hi, source, source_ref, status)
              VALUES (${id}::uuid, ${lo}::uuid, ${hi}::uuid, 'swipe', ${swipeId}::uuid, 'active')
              ON CONFLICT (user_lo, user_hi) WHERE status = 'active' DO NOTHING RETURNING id`;
            if (inserted.length) {
              matchId = inserted[0]!.id;
              await this.outbox.write(tx, { type: 'match.created', to: [userId, b.targetId], data: { matchId, source: 'swipe' }, aggregateId: matchId });
            } else {
              const existing = await tx.match.findFirst({ where: { userLo: lo, userHi: hi, status: 'active' }, select: { id: true } });
              matchId = existing?.id ?? null;
            }
          }
        }
        return { swipeId, matched: !!matchId, matchId };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    const limits = await this.usage.limits(userId);
    return { ...result, remaining: Math.max(0, limits.swipes.limit - limits.swipes.used) };
  }

  /** Last swipe only, within 30 s, not if it made a match. Quota is not refunded. */
  async undo(userId: string) {
    const last = await this.prisma.swipe.findFirst({ where: { actorId: userId }, orderBy: { createdAt: 'desc' } });
    if (!last || Date.now() - last.createdAt.getTime() > UNDO_WINDOW_SECONDS * 1000) {
      throw new AppError('CONFLICT', 'Nothing to undo');
    }
    const made = await this.prisma.match.findFirst({ where: { source: 'swipe', sourceRef: last.id } });
    if (made) throw new AppError('CONFLICT', "You can't undo a match");
    await this.prisma.swipe.delete({ where: { id: last.id } });
    await this.redis.client.del(`discover:${userId}`);
    return { undoneTargetId: last.targetId };
  }
}
