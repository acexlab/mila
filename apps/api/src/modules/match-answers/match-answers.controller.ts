import { Body, Controller, Delete, Get, Put, UseGuards } from '@nestjs/common';
import { matchAnswersPutSchema, privateAnswersPutSchema, type MatchAnswersPutInput, type PrivateAnswersPutInput } from '@mila/shared';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { AuthGuard } from '../../guards/auth.guard';
import { VerifiedAdultGuard } from '../../guards/eligibility.guards';
import { MatchAnswersService } from './match-answers.service';

/** Every route is about the signed-in person only. */
@Controller('v1/me')
@UseGuards(AuthGuard, VerifiedAdultGuard)
export class MatchAnswersController {
  constructor(private readonly answers: MatchAnswersService) {}

  @Get('match-answers')
  mine(@CurrentUser() u: AuthUser) {
    return this.answers.mine(u.id);
  }

  @Put('match-answers')
  save(@CurrentUser() u: AuthUser, @Body(zbody(matchAnswersPutSchema)) b: MatchAnswersPutInput) {
    return this.answers.save(u.id, b);
  }

  @Put('private-answers')
  savePrivate(@CurrentUser() u: AuthUser, @Body(zbody(privateAnswersPutSchema)) b: PrivateAnswersPutInput) {
    return this.answers.savePrivate(u.id, b);
  }

  @Delete('private-answers')
  deletePrivate(@CurrentUser() u: AuthUser) {
    return this.answers.deletePrivate(u.id);
  }
}
