import { Global, Module } from '@nestjs/common';
import { AppConfigService } from './app-config.service';
import { AuditService } from './audit.service';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { OutboxPublisher } from './outbox.publisher';
import { OutboxService } from './outbox.service';
import { PhoneCryptoService } from './phone-crypto.service';
import { PrismaService } from './prisma.service';
import { PlanService } from './plan.service';
import { FcmPushSender, PUSH_SENDER, PushService } from './push.service';
import { RateLimitService } from './rate-limit.service';
import { RealtimeBus } from './realtime-bus.service';
import { RedisService } from './redis.service';
import { StorageService } from './storage.service';
import { UsageService } from './usage.service';

const providers = [
  PrismaService, RedisService, PhoneCryptoService, AppConfigService, RateLimitService, AuditService, OutboxService,
  OutboxPublisher, RealtimeBus, PushService, StorageService, PlanService, UsageService, IdempotencyInterceptor,
  { provide: PUSH_SENDER, useClass: FcmPushSender },
];

@Global()
@Module({ providers, exports: providers })
export class InfraModule {}
