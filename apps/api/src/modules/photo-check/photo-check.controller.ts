import { Controller, Body, Delete, HttpCode, Post, UseGuards } from '@nestjs/common';
import { photoCheckStartSchema } from '@mila/shared';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { AuthGuard } from '../../guards/auth.guard';
import { VerifiedAdultGuard } from '../../guards/eligibility.guards';
import { PhotoCheckService } from './photo-check.service';

/** The state of the check is part of GET /v1/me. */
@Controller('v1/me/photo-check')
@UseGuards(AuthGuard)
export class PhotoCheckController {
  constructor(private readonly checks: PhotoCheckService) {}

  @Post('start')
  @UseGuards(VerifiedAdultGuard)
  start(@CurrentUser() u: AuthUser, @Body(zbody(photoCheckStartSchema)) _consent: unknown) {
    return this.checks.start(u.id);
  }
  @Post('submit')
  @HttpCode(202)
  @UseGuards(VerifiedAdultGuard)
  submit(@CurrentUser() u: AuthUser) {
    return this.checks.submit(u.id);
  }
  @Delete()
  @HttpCode(204)
  async withdraw(@CurrentUser() u: AuthUser) {
    await this.checks.withdraw(u.id);
  }
}
