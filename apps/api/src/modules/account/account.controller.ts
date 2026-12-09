import { Body, Controller, Delete, HttpCode, Post, UseGuards } from '@nestjs/common';
import { grievanceSchema } from '@mila/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { AuthGuard } from '../../guards/auth.guard';
import { AccountService } from './account.service';

@Controller('v1/me')
@UseGuards(AuthGuard)
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Delete()
  @HttpCode(202)
  async delete(@CurrentUser() u: AuthUser) {
    await this.account.delete(u.id);
    return { status: 'deleted', purgeAfterDays: 30 };
  }

  @Post('grievances')
  grievance(@CurrentUser() u: AuthUser, @Body(zbody(grievanceSchema)) b: z.infer<typeof grievanceSchema>) {
    return this.account.grievance(u.id, b.category, b.message);
  }
}
