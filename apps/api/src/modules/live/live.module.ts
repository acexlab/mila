import { Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module';
import { LiveController, LiveKitWebhookController } from './live.controller';
import { LiveQueueService } from './live-queue.service';
import { LiveSessionsService } from './live-sessions.service';
import { LIVEKIT, LiveKitServerGateway } from './livekit.gateway';
import { MatcherService } from './matcher.service';

@Module({
  imports: [ProfilesModule],
  controllers: [LiveController, LiveKitWebhookController],
  providers: [LiveQueueService, LiveSessionsService, MatcherService, { provide: LIVEKIT, useClass: LiveKitServerGateway }],
  exports: [LiveQueueService, LiveSessionsService, MatcherService],
})
export class LiveModule {}
