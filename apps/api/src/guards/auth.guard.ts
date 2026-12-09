import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AppError } from '../common/errors';
import type { AuthedRequest } from '../common/current-user';
import { PrismaService } from '../infra/prisma.service';
import { JwtService } from './jwt.service';

/** Bearer JWT + a live (not revoked) session family + an account that can still sign in. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const h = req.headers['authorization'];
    const token = typeof h === 'string' && h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) throw new AppError('UNAUTHENTICATED', 'Sign in required');
    const claims = await this.jwt.verify(token);
    if (!claims) throw new AppError('UNAUTHENTICATED', 'Session expired');
    const session = await this.prisma.authSession.findFirst({
      where: { familyId: claims.sid, userId: claims.sub, revokedAt: null, rotatedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, user: { select: { id: true, role: true, status: true } } },
    });
    if (!session || ['banned', 'deleted'].includes(session.user.status)) {
      throw new AppError('UNAUTHENTICATED', 'Session expired');
    }
    req.user = { id: session.user.id, sessionFamilyId: claims.sid, role: session.user.role, status: session.user.status };
    return true;
  }
}
