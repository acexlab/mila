import { applyDecorators, UseGuards } from '@nestjs/common';
import { AuthGuard } from './auth.guard';
import { ActiveAccountGuard, CompletedProfileGuard, NotLiveRestrictedGuard, VerifiedAdultGuard } from './eligibility.guards';

export const Authed = () => UseGuards(AuthGuard);
/** Discover / Live / chat: signed in + verified adult + completed profile + active (BACKEND.md §4). */
export const Eligible = () => applyDecorators(UseGuards(AuthGuard, VerifiedAdultGuard, CompletedProfileGuard, ActiveAccountGuard));
export const LiveEligible = () =>
  applyDecorators(UseGuards(AuthGuard, VerifiedAdultGuard, CompletedProfileGuard, ActiveAccountGuard, NotLiveRestrictedGuard));
