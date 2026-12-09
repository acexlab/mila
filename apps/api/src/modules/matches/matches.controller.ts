import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { sendMessageSchema, type SendMessageInput } from '@mila/shared';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { AuthGuard } from '../../guards/auth.guard';
import { CompletedProfileGuard, VerifiedAdultGuard } from '../../guards/eligibility.guards';
import { MatchesService } from './matches.service';

// Paused users keep their chats (BACKEND.md §11), so no ActiveAccountGuard here.
@Controller('v1/matches')
@UseGuards(AuthGuard, VerifiedAdultGuard, CompletedProfileGuard)
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.matches.list(u.id);
  }
  @Get(':id/messages')
  messages(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Query('cursor') cursor?: string) {
    return this.matches.messages(u.id, id, cursor);
  }
  @Post(':id/messages')
  send(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(zbody(sendMessageSchema)) b: SendMessageInput) {
    return this.matches.send(u.id, id, b);
  }
  @Post(':id/read')
  @HttpCode(200)
  read(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.matches.read(u.id, id);
  }
  @Post(':id/unmatch')
  @HttpCode(204)
  async unmatch(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.matches.unmatch(u.id, id);
  }
}
