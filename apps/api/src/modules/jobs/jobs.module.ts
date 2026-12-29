import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { AccountModule } from '../account/account.module';
import { LiveModule } from '../live/live.module';
import { ProfilesModule } from '../profiles/profiles.module';
import { RetentionService } from './retention.service';
import { WorkersService } from './workers.service';

@Module({ imports: [AccountModule, AdminModule, LiveModule, ProfilesModule], providers: [RetentionService, WorkersService], exports: [RetentionService] })
export class JobsModule {}
