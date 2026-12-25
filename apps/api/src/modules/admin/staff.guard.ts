import { CanActivate, createParamDecorator, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { StaffAccount } from '@prisma/client';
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

const ADMIN_ONLY = 'adminOnly';
export const AdminOnly = () => SetMetadata(ADMIN_ONLY, true);

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly staff: StaffService, private readonly reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<StaffRequest>();
    const token = staffToken(req);
    const staff = token ? await this.staff.session(token) : null;
    if (!staff) throw new AppError('UNAUTHENTICATED', 'Sign in again');
    if (this.reflector.getAllAndOverride<boolean>(ADMIN_ONLY, [ctx.getHandler(), ctx.getClass()]) && staff.role !== 'admin') {
      throw new AppError('FORBIDDEN', 'Only an admin can do this');
    }
    req.staff = staff;
    return true;
  }
}
export const CurrentStaff = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<StaffRequest>().staff!);
