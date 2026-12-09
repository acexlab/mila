import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { blockSchema, reportSchema, type ReportInput } from '@mila/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { AuthGuard } from '../../guards/auth.guard';
import { SafetyService } from './safety.service';

@Controller('v1')
@UseGuards(AuthGuard)
export class SafetyController {
  constructor(private readonly safety: SafetyService) {}

  @Post('blocks')
  @HttpCode(204)
  async block(@CurrentUser() u: AuthUser, @Body(zbody(blockSchema)) b: z.infer<typeof blockSchema>) {
    await this.safety.block(u.id, b.userId);
  }
  @Delete('blocks/:userId')
  @HttpCode(204)
  async unblock(@CurrentUser() u: AuthUser, @Param('userId', new ParseUUIDPipe()) id: string) {
    await this.safety.unblock(u.id, id);
  }
  @Get('blocks')
  list(@CurrentUser() u: AuthUser) {
    return this.safety.list(u.id);
  }
  @Post('reports')
  report(@CurrentUser() u: AuthUser, @Body(zbody(reportSchema)) b: ReportInput) {
    return this.safety.report(u.id, b);
  }
}
