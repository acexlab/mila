import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { ConfigModule } from './config/config.module';
import { loadEnv } from './config/env';
import { loggerParams } from './common/logger';
import { GuardsModule } from './guards/guards.module';
import { IdempotencyInterceptor } from './infra/idempotency.interceptor';
import { InfraModule } from './infra/infra.module';
import { AccountModule } from './modules/account/account.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { DiscoverModule } from './modules/discover/discover.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { HealthModule } from './modules/health/health.module';
import { LegalModule } from './modules/legal/legal.module';
import { LiveModule } from './modules/live/live.module';
import { MatchesModule } from './modules/matches/matches.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SafetyModule } from './modules/safety/safety.module';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({ useFactory: () => loggerParams(loadEnv()) }),
    InfraModule,
    GuardsModule,
    HealthModule,
    LegalModule,
    AuthModule,
    ProfilesModule,
    DiscoverModule,
    MatchesModule,
    SafetyModule,
    LiveModule,
    RealtimeModule,
    AccountModule,
    AdminModule,
    JobsModule,
  ],
  providers: [{ provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor }],
})
export class AppModule {}
