import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  firebaseLoginSchema, otpStartSchema, otpVerifySchema, refreshSchema,
  type FirebaseLoginInput, type OtpStartInput, type OtpVerifyInput, type RefreshInput,
} from '@mila/shared';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { zbody } from '../../common/zod.pipe';
import { ENV, type Env } from '../../config/env';
import { AppCheckGuard } from '../../guards/app-check';
import { AuthGuard } from '../../guards/auth.guard';
import { AuthService } from './auth.service';

@Controller('v1/auth')
export class AuthController {
  constructor(private readonly auth: AuthService, @Inject(ENV) private readonly env: Env) {}

  private otpOn() {
    // OTP endpoints don't exist unless enabled (404, same as an unknown route).
    if (!this.env.AUTH_PROVIDERS.includes('otp')) throw new NotFoundException();
  }

  @Post('otp/start')
  @HttpCode(200)
  @UseGuards(AppCheckGuard)
  start(@Body(zbody(otpStartSchema)) b: OtpStartInput, @Req() req: Request) {
    this.otpOn();
    return this.auth.startOtp(b.phone, req.ip);
  }

  @Post('otp/verify')
  @HttpCode(200)
  @UseGuards(AppCheckGuard)
  verify(@Body(zbody(otpVerifySchema)) b: OtpVerifyInput, @Req() req: Request) {
    this.otpOn();
    return this.auth.verifyOtp(b.phone, b.code, { deviceId: b.deviceId, platform: b.platform, userAgent: req.header('user-agent'), ip: req.ip });
  }

  @Post('firebase')
  @HttpCode(200)
  @UseGuards(AppCheckGuard)
  firebase(@Body(zbody(firebaseLoginSchema)) b: FirebaseLoginInput, @Req() req: Request) {
    if (!this.env.AUTH_PROVIDERS.includes('firebase')) throw new NotFoundException();
    return this.auth.loginWithFirebase(b.idToken, { deviceId: b.deviceId, platform: b.platform, userAgent: req.header('user-agent'), ip: req.ip });
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body(zbody(refreshSchema)) b: RefreshInput, @Req() req: Request) {
    return this.auth.refresh(b.refreshToken, { userAgent: req.header('user-agent'), ip: req.ip });
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async logout(@CurrentUser() u: AuthUser) {
    await this.auth.logout(u.id, u.sessionFamilyId);
  }

  @Post('logout-all')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async logoutAll(@CurrentUser() u: AuthUser) {
    await this.auth.logoutAll(u.id);
  }
}

@Controller('v1/me/sessions')
@UseGuards(AuthGuard)
export class SessionsController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.auth.listSessions(u.id, u.sessionFamilyId);
  }

  @Delete(':id')
  @HttpCode(204)
  async revoke(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.auth.revokeSession(u.id, id);
  }
}
