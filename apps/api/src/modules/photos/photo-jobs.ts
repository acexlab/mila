import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV, type Env } from '../../config/env';
import { RedisService } from '../../infra/redis.service';

export const PHOTO_QUEUE = 'photos';

@Injectable()
export class PhotoJobs implements OnModuleDestroy {
  private queue?: Queue;
  constructor(private readonly redis: RedisService, @Inject(ENV) private readonly env: Env) {}

  private q(): Queue {
    this.queue ??= new Queue(PHOTO_QUEUE, { connection: this.redis.bullConnection() });
    return this.queue;
  }
  async enqueue(photoId: string) {
    if (this.env.NODE_ENV === 'test') return; // tests call PhotoProcessor directly
    await this.q().add('process', { photoId }, { jobId: `photo-${photoId}`, attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: 1000, removeOnFail: 1000 });
  }
  async onModuleDestroy() {
    await this.queue?.close();
  }
}
