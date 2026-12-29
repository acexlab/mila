import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module';
import { ProfilesModule } from '../profiles/profiles.module';
import { AdminQueries } from './admin-queries.service';
import { AdminAuthController, AdminController } from './admin.controller';
import { ModerationService } from './moderation.service';
import { PremiumService } from './premium.service';
import { StaffService } from './staff.service';

/** S04: the staff console's API. The console itself is apps/admin. */
@Module({
  imports: [AccountModule, ProfilesModule],
  controllers: [AdminAuthController, AdminController],
  providers: [StaffService, ModerationService, AdminQueries, PremiumService],
  exports: [StaffService, ModerationService],
})
export class AdminModule {}
