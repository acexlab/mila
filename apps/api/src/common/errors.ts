import { HttpException } from '@nestjs/common';
import type { ErrorCode, NotEligibleReason } from '@mila/shared';

const STATUS: Record<ErrorCode, number> = {
  QUOTA_EXCEEDED: 429,
  NOT_ELIGIBLE: 403,
  ALREADY_IN_SESSION: 409,
  SESSION_ENDED: 409,
  MODE_DISABLED: 503,
  BLOCKED: 403,
  RATE_LIMITED: 429,
  VALIDATION_FAILED: 400,
  NOT_FOUND: 404,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  CONFLICT: 409,
  IDEMPOTENCY_CONFLICT: 409,
  DEPENDENCY_DOWN: 503,
  INTERNAL: 500,
};
const RETRYABLE = new Set<ErrorCode>(['RATE_LIMITED', 'DEPENDENCY_DOWN', 'INTERNAL', 'MODE_DISABLED']);

export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly opts: { reason?: NotEligibleReason | string; details?: unknown; status?: number } = {},
  ) {
    super(message, opts.status ?? STATUS[code]);
  }
  get retryable(): boolean {
    return RETRYABLE.has(this.code);
  }
}

export const notFound = (what = 'Not found') => new AppError('NOT_FOUND', what);
export const notEligible = (reason: NotEligibleReason, message = 'Not available for your account right now') =>
  new AppError('NOT_ELIGIBLE', message, { reason });
