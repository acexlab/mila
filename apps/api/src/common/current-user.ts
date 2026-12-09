import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { UserRole, UserStatus } from '@prisma/client';

export interface AuthUser {
  id: string;
  sessionFamilyId: string;
  role: UserRole;
  status: UserStatus;
}
export interface AuthedRequest {
  user?: AuthUser;
  ip?: string;
  id?: string;
  headers: Record<string, string | string[] | undefined>;
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  return req.user as AuthUser;
});
export const ClientIp = createParamDecorator((_: unknown, ctx: ExecutionContext): string | undefined => {
  return ctx.switchToHttp().getRequest<AuthedRequest>().ip;
});
