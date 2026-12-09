import { Global, Module } from '@nestjs/common';
import { AppCheckGuard, APP_CHECK_VERIFIER, FirebaseAppCheckVerifier } from './app-check';
import { AuthGuard } from './auth.guard';
import {
  ActiveAccountGuard, CompletedProfileGuard, NotLiveRestrictedGuard, RoleGuard, VerifiedAdultGuard,
} from './eligibility.guards';
import { JwtService } from './jwt.service';

const guards = [JwtService, AuthGuard, VerifiedAdultGuard, CompletedProfileGuard, ActiveAccountGuard, NotLiveRestrictedGuard, RoleGuard, AppCheckGuard];

@Global()
@Module({
  providers: [...guards, { provide: APP_CHECK_VERIFIER, useClass: FirebaseAppCheckVerifier }],
  exports: [...guards, APP_CHECK_VERIFIER],
})
export class GuardsModule {}
