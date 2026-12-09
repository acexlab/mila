import { Body, Controller, Get, HttpCode, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  ageCheckStartSchema, consentsPostSchema, interestsPutSchema, preferencesPatchSchema, profilePatchSchema, promptsPutSchema, pushTokenSchema,
  type AgeCheckStartInput, type ConsentsPostInput, type InterestsPutInput, type PreferencesPatchInput, type ProfilePatchInput, type PromptsPutInput,
} from '@mila/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { AuthGuard } from '../../guards/auth.guard';
import { VerifiedAdultGuard } from '../../guards/eligibility.guards';
import { ProfilesService } from './profiles.service';

@Controller('v1/me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  me(@CurrentUser() u: AuthUser) {
    return this.profiles.me(u.id);
  }

  @Post('age-check/start')
  @HttpCode(200)
  ageCheck(@CurrentUser() u: AuthUser, @Body(zbody(ageCheckStartSchema)) b: AgeCheckStartInput) {
    return this.profiles.ageCheck(u.id, b.birthDate);
  }

  @Patch('profile')
  @UseGuards(VerifiedAdultGuard)
  profile(@CurrentUser() u: AuthUser, @Body(zbody(profilePatchSchema)) b: ProfilePatchInput) {
    return this.profiles.patchProfile(u.id, b);
  }

  @Put('prompts')
  @UseGuards(VerifiedAdultGuard)
  prompts(@CurrentUser() u: AuthUser, @Body(zbody(promptsPutSchema)) b: PromptsPutInput) {
    return this.profiles.putPrompts(u.id, b);
  }

  @Put('interests')
  @UseGuards(VerifiedAdultGuard)
  interests(@CurrentUser() u: AuthUser, @Body(zbody(interestsPutSchema)) b: InterestsPutInput) {
    return this.profiles.putInterests(u.id, b);
  }

  @Patch('preferences')
  @UseGuards(VerifiedAdultGuard)
  preferences(@CurrentUser() u: AuthUser, @Body(zbody(preferencesPatchSchema)) b: PreferencesPatchInput) {
    return this.profiles.patchPreferences(u.id, b);
  }

  @Post('consents')
  @HttpCode(200)
  consents(@CurrentUser() u: AuthUser, @Body(zbody(consentsPostSchema)) b: ConsentsPostInput, @Req() req: Request) {
    return this.profiles.acceptConsents(u.id, b, req.ip);
  }

  @Post('pause')
  @HttpCode(200)
  pause(@CurrentUser() u: AuthUser) {
    return this.profiles.setPaused(u.id, true);
  }

  @Post('unpause')
  @HttpCode(200)
  unpause(@CurrentUser() u: AuthUser) {
    return this.profiles.setPaused(u.id, false);
  }

  @Post('push-tokens')
  @HttpCode(204)
  async pushToken(@CurrentUser() u: AuthUser, @Body(zbody(pushTokenSchema)) b: z.infer<typeof pushTokenSchema>) {
    await this.profiles.addPushToken(u.id, b.token, b.platform);
  }
}
