import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from './errors';

/** Every error leaves the API as {error:{code,message,retryable,correlationId}} (BACKEND.md §5). */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('ErrorFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string }>();
    const correlationId = String(req?.id ?? res.getHeader?.('x-request-id') ?? 'unknown');

    let status = 500;
    let body: Record<string, unknown>;
    if (exception instanceof AppError) {
      status = exception.getStatus();
      body = {
        code: exception.code,
        message: exception.message,
        retryable: exception.retryable,
        ...(exception.opts.reason ? { reason: exception.opts.reason } : {}),
        ...(exception.opts.details ? { details: exception.opts.details } : {}),
      };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const code =
        status === 404 ? 'NOT_FOUND' : status === 401 ? 'UNAUTHENTICATED' : status === 403 ? 'FORBIDDEN'
        : status === 429 ? 'RATE_LIMITED' : status === 413 || status === 400 ? 'VALIDATION_FAILED' : 'INTERNAL';
      body = { code, message: status === 404 ? 'Not found' : exception.message, retryable: status === 429 };
    } else {
      // Unknown errors never leak internals to the client.
      this.log.error({ err: exception, correlationId }, 'unhandled error');
      body = { code: 'INTERNAL', message: 'Something went wrong', retryable: true };
    }
    if (status >= 500 && exception instanceof HttpException) {
      this.log.warn({ code: body.code, correlationId }, 'server error response');
    }
    if (typeof res.status !== 'function') return; // non-HTTP context
    res.status(status).json({ error: { ...body, correlationId } });
  }
}
