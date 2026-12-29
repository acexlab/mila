import { z } from 'zod';

export const ErrorCode = [
  'QUOTA_EXCEEDED', 'NOT_ELIGIBLE', 'ALREADY_IN_SESSION', 'SESSION_ENDED', 'MODE_DISABLED', 'BLOCKED',
  'RATE_LIMITED', 'VALIDATION_FAILED', 'NOT_FOUND', 'UNAUTHENTICATED', 'FORBIDDEN', 'CONFLICT',
  'IDEMPOTENCY_CONFLICT', 'DEPENDENCY_DOWN', 'INTERNAL',
] as const;
export type ErrorCode = (typeof ErrorCode)[number];

/** Reasons attached to NOT_ELIGIBLE so the app can route the user. */
export const NotEligibleReason = [
  'PROFILE_INCOMPLETE', 'AGE_CHECK_REQUIRED', 'UNDERAGE', 'CONSENT_REQUIRED', 'RESTRICTED', 'PAUSED',
  'PHOTOS_REQUIRED', 'APP_CHECK_FAILED', 'LOGIN_DISABLED', 'ACCOUNT_INACTIVE',
  'PLAN_REQUIRED',
] as const;
export type NotEligibleReason = (typeof NotEligibleReason)[number];

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum(ErrorCode),
    message: z.string(),
    retryable: z.boolean(),
    correlationId: z.string(),
    reason: z.string().optional(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
