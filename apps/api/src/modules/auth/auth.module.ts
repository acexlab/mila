import { Module } from '@nestjs/common';
import { AuthController, SessionsController } from './auth.controller';
import { AuthService } from './auth.service';
import { AdminFirebaseTokenVerifier, FIREBASE_VERIFIER } from './firebase-verifier';
import { ConsoleOtpProvider, OTP_PROVIDER } from './otp.provider';

@Module({
  controllers: [AuthController, SessionsController],
  providers: [
    AuthService,
    { provide: OTP_PROVIDER, useClass: ConsoleOtpProvider },
    { provide: FIREBASE_VERIFIER, useClass: AdminFirebaseTokenVerifier },
  ],
  exports: [AuthService],
})
export class AuthModule {}
