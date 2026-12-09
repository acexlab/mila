import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { ENV, type Env } from '../config/env';

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;
  private subscriber?: Redis;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, enableOfflineQueue: false, lazyConnect: false });
    this.client.on('error', () => undefined); // surfaced through health checks instead of crashing
  }

  /** Separate connection for pub/sub (a subscribed connection can't run commands). */
  sub(): Redis {
    if (!this.subscriber) {
      this.subscriber = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: null });
      this.subscriber.on('error', () => undefined);
    }
    return this.subscriber;
  }

  /** Plain connection options for BullMQ, which manages its own connections. */
  bullConnection() {
    const u = new URL(this.env.REDIS_URL);
    return {
      host: u.hostname,
      port: Number(u.port || 6379),
      password: u.password ? decodeURIComponent(u.password) : undefined,
      username: u.username ? decodeURIComponent(u.username) : undefined,
      db: u.pathname && u.pathname !== '/' ? Number(u.pathname.slice(1)) : 0,
      maxRetriesPerRequest: null,
    };
  }

  async onModuleDestroy() {
    this.client.disconnect();
    this.subscriber?.disconnect();
  }
}
