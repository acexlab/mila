import { Body, Controller, Delete, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { appealSchema, consentWithdrawSchema, grievanceSchema } from '@mila/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { AuthGuard } from '../../guards/auth.guard';
import { AccountService } from './account.service';
import { ExportService } from './export.service';

@Controller('v1/me')
@UseGuards(AuthGuard)
export class AccountController {
  constructor(private readonly account: AccountService, private readonly exports: ExportService) {}

  @Delete()
  @HttpCode(202)
  async delete(@CurrentUser() u: AuthUser) {
    await this.account.delete(u.id);
    return { status: 'deleted', purgeAfterDays: 30 };
  }

  /** Withdrawing the terms or privacy notice means we can't keep the account, so it starts deletion. */
  @Post('consents/withdraw')
  @HttpCode(202)
  async withdraw(@CurrentUser() u: AuthUser, @Body(zbody(consentWithdrawSchema)) b: z.infer<typeof consentWithdrawSchema>) {
    await this.account.withdrawConsent(u.id, b.doc);
    return { status: 'deleted', purgeAfterDays: 30 };
  }

  @Post('export')
  @HttpCode(202)
  requestExport(@CurrentUser() u: AuthUser) {
    return this.exports.request(u.id);
  }

  @Get('export')
  exportStatus(@CurrentUser() u: AuthUser) {
    return this.exports.status(u.id);
  }

  @Post('grievances')
  grievance(@CurrentUser() u: AuthUser, @Body(zbody(grievanceSchema)) b: z.infer<typeof grievanceSchema>) {
    return this.account.grievance(u.id, b.category, b.message);
  }

  @Get('grievances')
  grievances(@CurrentUser() u: AuthUser) {
    return this.account.grievances(u.id);
  }

  @Post('appeals')
  appeal(@CurrentUser() u: AuthUser, @Body(zbody(appealSchema)) b: z.infer<typeof appealSchema>) {
    return this.account.appeal(u.id, b.message);
  }
}
