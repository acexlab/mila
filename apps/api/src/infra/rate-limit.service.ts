import { Injectable } from '@nestjs/common';
import { AppError } from '../common/errors';
import { RedisService } from './redis.service';

/** Fixed-window counters in Redis. Shared by every API instance. */
@Injectable()
export class RateLimitService {
  constructor(private readonly redis: RedisService) {}

  async hit(key: string, limit: number, windowSec: number): Promise<{ ok: boolean; remaining: number }> {
    const k = `rl:${key}`;
    const n = await this.redis.client.incr(k);
    if (n === 1) await this.redis.client.expire(k, windowSec);
    return { ok: n <= limit, remaining: Math.max(0, limit - n) };
  }

  async reset(key: string) {
    await this.redis.client.del(`rl:${key}`);
  }

  async enforce(key: string, limit: number, windowSec: number, message = 'Too many attempts. Try again later.') {
    const r = await this.hit(key, limit, windowSec);
    if (!r.ok) throw new AppError('RATE_LIMITED', message);
  }
}
