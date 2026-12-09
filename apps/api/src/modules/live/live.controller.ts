import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { liveChatSendSchema, liveDecisionSchema, liveModeParam } from '@mila/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { AppError } from '../../common/errors';
import { zbody, ZodPipe } from '../../common/zod.pipe';
import { LiveEligible } from '../../guards';
import { AppCheckGuard } from '../../guards/app-check';
import { AuthGuard } from '../../guards/auth.guard';
import { LiveQueueService } from './live-queue.service';
import { LiveSessionsService } from './live-sessions.service';
import { Inject } from '@nestjs/common';
import { LIVEKIT, type LiveKitGateway } from './livekit.gateway';

@Controller('v1/live')
export class LiveController {
  constructor(private readonly queue: LiveQueueService, private readonly sessions: LiveSessionsService) {}

  @Post(':mode/join')
  @HttpCode(200)
  @LiveEligible()
  @UseGuards(AppCheckGuard)
  join(@CurrentUser() u: AuthUser, @Param('mode', new ZodPipe(liveModeParam)) mode: 'audio' | 'chat') {
    return this.queue.join(u.id, mode);
  }

  @Delete(':mode/join')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async leaveQueue(@CurrentUser() u: AuthUser) {
    await this.queue.leave(u.id);
  }

  @Post('heartbeat')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  heartbeat(@CurrentUser() u: AuthUser) {
    return this.queue.heartbeat(u.id);
  }

  @Get('current')
  @UseGuards(AuthGuard)
  current(@CurrentUser() u: AuthUser) {
    return this.sessions.current(u.id);
  }

  @Get('sessions/:id')
  @UseGuards(AuthGuard)
  get(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.sessions.dto(u.id, id);
  }

  @Post('sessions/:id/token')
  @HttpCode(200)
  @LiveEligible()
  token(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.sessions.token(u.id, id);
  }

  @Post('sessions/:id/leave')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  leave(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.sessions.leave(u.id, id);
  }

  @Post('sessions/:id/skip')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  skip(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.sessions.skip(u.id, id);
  }

  @Post('sessions/:id/like')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  like(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.sessions.like(u.id, id);
  }

  @Post('sessions/:id/decision')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  decide(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(zbody(liveDecisionSchema)) b: z.infer<typeof liveDecisionSchema>) {
    return this.sessions.decide(u.id, id, b.decision);
  }

  @Get('sessions/:id/messages')
  @UseGuards(AuthGuard)
  messages(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Query('after') after?: string) {
    return this.sessions.listChat(u.id, id, after);
  }

  @Post('sessions/:id/messages')
  @UseGuards(AuthGuard)
  send(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string, @Body(zbody(liveChatSendSchema)) b: z.infer<typeof liveChatSendSchema>) {
    return this.sessions.sendChat(u.id, id, b.clientMsgId, b.body);
  }
}

@Controller('v1/livekit')
export class LiveKitWebhookController {
  constructor(private readonly sessions: LiveSessionsService, @Inject(LIVEKIT) private readonly livekit: LiveKitGateway) {}

  @Post('webhook')
  @HttpCode(200)
  async webhook(@Req() req: Request & { rawBody?: Buffer }, @Headers('authorization') auth?: string) {
    let event;
    try {
      event = await this.livekit.receiveWebhook(req.rawBody?.toString('utf8') ?? '', auth);
    } catch {
      throw new AppError('UNAUTHENTICATED', 'Bad signature');
    }
    await this.sessions.onWebhook(event);
    return { ok: true };
  }
}
