import { CanActivate, createParamDecorator, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { StaffRole } from '@mila/shared';
import type { StaffAccount, UserRole } from '@prisma/client';
import type { Request } from 'express';
import { AppError } from '../../common/errors';
import { StaffService } from './staff.service';

export const STAFF_COOKIE = 'mila_staff';
type StaffRequest = Request & { staff?: StaffAccount };
export const staffToken = (req: Request) =>
  (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(`${STAFF_COOKIE}=`))?.slice(STAFF_COOKIE.length + 1);

/** Other websites can't add this header without permission, so they can't act with a staff member's cookie. */
@Injectable()
export class ConsoleRequestGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (req.method !== 'GET' && req.headers['x-mila-admin'] !== '1') throw new AppError('FORBIDDEN', 'Not allowed');
    return true;
  }
}

const LOWEST_ROLE = 'lowestRole';
const RANK: Record<UserRole, number> = { user: 0, moderator: 1, admin: 2, super_admin: 3 };
export const atLeast = (s: Pick<StaffAccount, 'role'>, role: StaffRole) => RANK[s.role] >= RANK[role];
/** Admins and super admins. */
export const AdminOnly = () => SetMetadata(LOWEST_ROLE, 'admin');
export const SuperAdminOnly = () => SetMetadata(LOWEST_ROLE, 'super_admin');

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly staff: StaffService, private readonly reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<StaffRequest>();
    const token = staffToken(req);
    const staff = token ? await this.staff.session(token) : null;
    if (!staff) throw new AppError('UNAUTHENTICATED', 'Sign in again');
    const needed = this.reflector.getAllAndOverride<StaffRole | undefined>(LOWEST_ROLE, [ctx.getHandler(), ctx.getClass()]);
    if (needed && !atLeast(staff, needed)) throw new AppError('FORBIDDEN', needed === 'admin' ? 'Only an admin can do this' : 'Only a super admin can do this');
    req.staff = staff;
    return true;
  }
}
export const CurrentStaff = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<StaffRequest>().staff!);
