import { apiErrorSchema, type ErrorCode } from '@mila/shared';

/** Every API failure becomes an ApiError with the shared {code,message,retryable,correlationId} shape. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly retryable: boolean,
    readonly correlationId: string,
    readonly reason?: string,
  ) {
    super(message);
  }
  static from(status: number, body: unknown): ApiError {
    const parsed = apiErrorSchema.safeParse(body);
    if (parsed.success) {
      const e = parsed.data.error;
      return new ApiError(status, e.code, e.message, e.retryable, e.correlationId, e.reason);
    }
    return new ApiError(status, status >= 500 ? 'INTERNAL' : 'VALIDATION_FAILED', 'Something went wrong. Try again.', status >= 500, 'none');
  }
  /** User-facing text for any thrown value. Never includes tokens or request bodies. */
  static message(e: unknown): string {
    return e instanceof ApiError ? e.message : 'Something went wrong. Try again.';
  }
  static network(): ApiError {
    return new ApiError(0, 'DEPENDENCY_DOWN', "Can't reach MILA. Check your connection.", true, 'none');
  }
}
