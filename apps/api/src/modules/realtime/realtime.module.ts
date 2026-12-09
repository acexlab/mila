import { Module } from '@nestjs/common';
import { LiveModule } from '../live/live.module';
import { RealtimeGateway } from './realtime.gateway';

@Module({ imports: [LiveModule], providers: [RealtimeGateway] })
export class RealtimeModule {}
