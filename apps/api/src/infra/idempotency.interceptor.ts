import { CallHandler, ExecutionContext, Injectable, NestInterceptor, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import { from, Observable, of } from 'rxjs';
import { mergeMap, catchError } from 'rxjs/operators';
import { AppError } from '../common/errors';
import type { AuthUser } from '../common/current-user';
import { PrismaService } from './prisma.service';

export const IDEMPOTENT = 'idempotent';
/** Mark a POST as idempotent. `required` rejects requests without an Idempotency-Key header. */
export const Idempotent = (opts: { required?: boolean } = {}) => SetMetadata(IDEMPOTENT, { required: !!opts.required });
const STALE_CLAIM_MS = 60_000;

/**
 * Claim-first idempotency: the key row is inserted before the handler runs, so two concurrent
 * retries can't both execute. The stored response is replayed for retries with the same body;
 * a different body under the same key is 409 IDEMPOTENCY_CONFLICT.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<{ required: boolean } | undefined>(IDEMPOTENT, ctx.getHandler());
    if (!meta) return next.handle();
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const res = ctx.switchToHttp().getResponse<Response>();
    const key = req.header('idempotency-key');
    if (!key) {
      if (meta.required) throw new AppError('VALIDATION_FAILED', 'Idempotency-Key header is required');
      return next.handle();
    }
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(key)) throw new AppError('VALIDATION_FAILED', 'Invalid Idempotency-Key');
    const userId = req.user!.id;
    // Real path (not the route pattern), so the same key can't replay across different targets.
    const command = `${req.method} ${req.originalUrl.split('?')[0]}`;
    const requestHash = createHash('sha256').update(command).update('\n').update(JSON.stringify(req.body ?? {})).digest('hex');

    return from(this.claim(userId, key, command, requestHash)).pipe(
      mergeMap((existing) => {
        if (existing) {
          res.status(existing.statusCode);
          res.setHeader('Idempotent-Replay', 'true');
          return of(existing.response);
        }
        return next.handle().pipe(
          mergeMap((body) =>
            from(
              this.prisma.idempotencyKey.update({
                where: { userId_key: { userId, key } },
                data: { status: 'done', response: (body ?? null) as Prisma.InputJsonValue, statusCode: res.statusCode || 200 },
              }),
            ).pipe(mergeMap(() => of(body))),
          ),
          catchError((err) =>
            // Failed commands release the key so the client can retry.
            from(this.prisma.idempotencyKey.delete({ where: { userId_key: { userId, key } } }).catch(() => undefined)).pipe(
              mergeMap(() => {
                throw err;
              }),
            ),
          ),
        );
      }),
    );
  }

  private async claim(userId: string, key: string, command: string, requestHash: string): Promise<{ statusCode: number; response: unknown } | null> {
    try {
      await this.prisma.idempotencyKey.create({ data: { userId, key, command, requestHash } });
      return null;
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    }
    const row = await this.prisma.idempotencyKey.findUnique({ where: { userId_key: { userId, key } } });
    if (!row) return this.claim(userId, key, command, requestHash);
    if (row.requestHash !== requestHash) {
      throw new AppError('IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was used for a different request');
    }
    if (row.status === 'done') return { statusCode: row.statusCode ?? 200, response: row.response };
    // In progress. Take over a claim abandoned by a crashed request; otherwise ask the client to retry.
    if (Date.now() - row.updatedAt.getTime() > STALE_CLAIM_MS) {
      const took = await this.prisma.idempotencyKey.updateMany({
        where: { userId, key, status: 'in_progress', updatedAt: row.updatedAt },
        data: { updatedAt: new Date() },
      });
      if (took.count === 1) return null;
    }
    throw new AppError('CONFLICT', 'The same request is still being processed', { status: 409 });
  }
}
