import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Worker } from 'bullmq';
import { ENV, type Env } from '../../config/env';
import { OutboxPublisher } from '../../infra/outbox.publisher';
import { RedisService } from '../../infra/redis.service';
import { ModerationService } from '../admin/moderation.service';
import { ExportService } from '../account/export.service';
import { LiveSessionsService } from '../live/live-sessions.service';
import { MatcherService } from '../live/matcher.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { PHOTO_QUEUE } from '../photos/photo-jobs';
import { PhotoProcessor } from '../photos/photo-processor';
import { RetentionService } from './retention.service';

/**
 * Background loops: outbox publisher, live matcher, live session timers, photo processing,
 * data exports, nightly retention. Runs in `worker.ts`, or inside the API when RUN_WORKERS_IN_API=true (dev).
 */
@Injectable()
export class WorkersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Workers');
  private timers: NodeJS.Timeout[] = [];
  private photoWorker?: Worker;
  private busy = new Set<string>();

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly outbox: OutboxPublisher,
    private readonly matcher: MatcherService,
    private readonly sessions: LiveSessionsService,
    private readonly photos: PhotoProcessor,
    private readonly retention: RetentionService,
    private readonly redis: RedisService,
    private readonly exports: ExportService,
    private readonly moderation: ModerationService,
    private readonly photoCheck: PhotoCheckService,
  ) {}

  /** Set by worker.ts; in the API only when RUN_WORKERS_IN_API is on. Never in tests. */
  static forceStart = false;
  /** Scripts (seed) set this so no loops start. */
  static disabled = false;

  onApplicationBootstrap() {
    if (this.env.NODE_ENV === 'test' || WorkersService.disabled) return;
    if (!WorkersService.forceStart && !this.env.RUN_WORKERS_IN_API) return;
    this.every('outbox', 500, () => this.outbox.publishBatch());
    this.every('matcher', 500, () => this.matcher.tickAll());
    this.every('live-timers', 1000, () => this.sessions.sweep());
    this.every('exports', 5000, () => this.exports.processPending());
    this.every('restrictions', 60_000, () => this.moderation.liftExpired());
    if (this.env.TEST_SELFIE_REVIEW) this.every('test-selfie-review', 2000, () => this.photoCheck.approveForTesting());
    this.every('retention', 6 * 3600_000, () => this.retention.runAll());
    this.photoWorker = new Worker(PHOTO_QUEUE, async (job) => this.photos.process(String(job.data.photoId)), {
      connection: this.redis.bullConnection(),
      concurrency: 2,
    });
    this.photoWorker.on('failed', (job, err) => this.log.warn({ jobId: job?.id, err: err.message }, 'photo job failed'));
    this.log.log('background workers started');
  }

  private every(name: string, ms: number, fn: () => Promise<unknown>) {
    this.timers.push(
      setInterval(() => {
        if (this.busy.has(name)) return;
        this.busy.add(name);
        fn().catch((e: Error) => this.log.warn({ job: name, err: e.message }, 'job failed')).finally(() => this.busy.delete(name));
      }, ms),
    );
  }

  async onModuleDestroy() {
    this.timers.forEach(clearInterval);
    await this.photoWorker?.close();
  }
}
