import { Module } from '@nestjs/common';
import { LiveModule } from '../live/live.module';
import { ProfilesModule } from '../profiles/profiles.module';
import { RetentionService } from './retention.service';
import { WorkersService } from './workers.service';

@Module({ imports: [LiveModule, ProfilesModule], providers: [RetentionService, WorkersService], exports: [RetentionService] })
export class JobsModule {}
