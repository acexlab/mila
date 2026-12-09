import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { swipeSchema, type SwipeInput } from '@mila/shared';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { Eligible } from '../../guards';
import { AppCheckGuard } from '../../guards/app-check';
import { Idempotent } from '../../infra/idempotency.interceptor';
import { DiscoverService } from './discover.service';

@Controller('v1/discover')
@Eligible()
export class DiscoverController {
  constructor(private readonly discover: DiscoverService) {}

  @Get('candidates')
  candidates(@CurrentUser() u: AuthUser, @Query('cursor') cursor?: string) {
    return this.discover.candidates(u.id, cursor);
  }

  @Post('swipes')
  @HttpCode(200)
  @UseGuards(AppCheckGuard)
  @Idempotent({ required: true })
  swipe(@CurrentUser() u: AuthUser, @Body(zbody(swipeSchema)) b: SwipeInput) {
    return this.discover.swipe(u.id, b);
  }

  @Post('undo')
  @HttpCode(200)
  undo(@CurrentUser() u: AuthUser) {
    return this.discover.undo(u.id);
  }
}
