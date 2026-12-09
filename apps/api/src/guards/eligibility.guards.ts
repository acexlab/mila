import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
import { LEGAL_VERSIONS, MIN_APPROVED_PHOTOS } from '@mila/shared';
import { AppError, notEligible } from '../common/errors';
import type { AuthedRequest } from '../common/current-user';
import { PrismaService } from '../infra/prisma.service';

/** Passed age check. */
@Injectable()
export class VerifiedAdultGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const user = ctx.switchToHttp().getRequest<AuthedRequest>().user!;
    const passed = await this.prisma.ageVerification.findFirst({ where: { userId: user.id, status: 'passed' }, select: { id: true } });
    if (!passed) throw notEligible('AGE_CHECK_REQUIRED', 'Confirm your age first');
    return true;
  }
}

/** Completed profile, ≥2 approved photos and the current legal versions accepted. */
@Injectable()
export class CompletedProfileGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const user = ctx.switchToHttp().getRequest<AuthedRequest>().user!;
    const [profile, photos, consents] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId: user.id }, select: { completedAt: true } }),
      this.prisma.profilePhoto.count({ where: { userId: user.id, state: 'approved' } }),
      this.prisma.consent.findMany({ where: { userId: user.id, withdrawnAt: null }, select: { doc: true, version: true } }),
    ]);
    const current = (Object.keys(LEGAL_VERSIONS) as (keyof typeof LEGAL_VERSIONS)[]).every((d) =>
      consents.some((c) => c.doc === d && c.version === LEGAL_VERSIONS[d]),
    );
    if (!current) throw notEligible('CONSENT_REQUIRED', 'Please review the updated terms');
    if (photos < MIN_APPROVED_PHOTOS) throw notEligible('PHOTOS_REQUIRED', 'Add at least 2 photos');
    if (!profile?.completedAt) throw notEligible('PROFILE_INCOMPLETE', 'Finish your profile first');
    return true;
  }
}

/** Account is active (not restricted, paused, banned or deleted). Paused users keep chat access elsewhere. */
@Injectable()
export class ActiveAccountGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const user = ctx.switchToHttp().getRequest<AuthedRequest>().user!;
    if (user.status === 'restricted') throw notEligible('RESTRICTED');
    if (user.status !== 'active') throw notEligible('ACCOUNT_INACTIVE');
    const pref = await this.prisma.preference.findUnique({ where: { userId: user.id }, select: { paused: true } });
    if (pref?.paused) throw notEligible('PAUSED', 'Your profile is paused');
    return true;
  }
}

/** Not restricted from live modes (moderation or underage report pending review). */
@Injectable()
export class NotLiveRestrictedGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const user = ctx.switchToHttp().getRequest<AuthedRequest>().user!;
    const u = await this.prisma.user.findUnique({ where: { id: user.id }, select: { liveRestricted: true } });
    if (u?.liveRestricted) throw notEligible('RESTRICTED', 'Live is not available for your account right now');
    return true;
  }
}

export const ROLES = 'roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);
@Injectable()
export class RoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const user = ctx.switchToHttp().getRequest<AuthedRequest>().user;
    if (!user || !roles.includes(user.role)) throw new AppError('FORBIDDEN', 'Not allowed');
    return true;
  }
}
