import { Injectable } from '@nestjs/common';
import { istDate, nextIstMidnight, type LimitsDto } from '@mila/shared';
import { AppError } from '../common/errors';
import { AppConfigService } from './app-config.service';
import { PlanService } from './plan.service';
import { PrismaService, type Tx } from './prisma.service';

export type UsageKind = 'swipes' | 'audio' | 'chats';
const COLUMN: Record<UsageKind, string> = { swipes: 'swipes_used', audio: 'audio_used', chats: 'chats_used' };

/** D01: quotas are consumed with a conditional UPDATE inside the caller's transaction. IST calendar day. */
@Injectable()
export class UsageService {
  constructor(private readonly prisma: PrismaService, private readonly config: AppConfigService, private readonly plans: PlanService) {}

  /** Only calls depend on the plan. */
  private async limit(userId: string, kind: UsageKind, tx?: Tx): Promise<number> {
    if (kind === 'audio') return (await this.plans.callsPerDay())[await this.plans.of(userId, tx)];
    return this.config.get(kind === 'swipes' ? 'swipes_per_day' : 'chat_per_day');
  }

  /** Throws QUOTA_EXCEEDED when the limit is reached. Must run inside a transaction. */
  async consume(tx: Tx, userId: string, kind: UsageKind, at = new Date()): Promise<number> {
    const limit = await this.limit(userId, kind, tx);
    const day = istDate(at);
    const col = COLUMN[kind];
    await tx.$executeRawUnsafe(
      `INSERT INTO daily_usage (user_id, usage_date) VALUES ($1::uuid, $2::date) ON CONFLICT DO NOTHING`,
      userId,
      day,
    );
    const rows = await tx.$queryRawUnsafe<{ used: number }[]>(
      `UPDATE daily_usage SET ${col} = ${col} + 1, version = version + 1, updated_at = now()
       WHERE user_id = $1::uuid AND usage_date = $2::date AND ${col} < $3 RETURNING ${col} AS used`,
      userId,
      day,
      limit,
    );
    if (rows.length === 0) {
      throw new AppError('QUOTA_EXCEEDED', kind === 'swipes' ? "That's today's swipes. New people at midnight." : "You've used today's sessions. More at midnight.", {
        reason: kind,
      });
    }
    return Number(rows[0]!.used);
  }

  async remaining(userId: string, kind: UsageKind, at = new Date()): Promise<number> {
    const l = await this.limits(userId, at);
    const v = l[kind === 'chats' ? 'chats' : kind];
    return Math.max(0, v.limit - v.used);
  }

  async limits(userId: string, at = new Date()): Promise<LimitsDto> {
    const row = await this.prisma.dailyUsage.findUnique({
      where: { userId_usageDate: { userId, usageDate: new Date(`${istDate(at)}T00:00:00Z`) } },
    });
    return {
      swipes: { used: row?.swipesUsed ?? 0, limit: await this.limit(userId, 'swipes') },
      audio: { used: row?.audioUsed ?? 0, limit: await this.limit(userId, 'audio') },
      chats: { used: row?.chatsUsed ?? 0, limit: await this.limit(userId, 'chats') },
      resetsAt: nextIstMidnight(at).toISOString(),
    };
  }
}
