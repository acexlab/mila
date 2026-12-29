import { ApiError } from '../api/errors';

const PLAIN: Record<string, string> = {
  'auth/invalid-verification-code': "That code isn't right. Check the SMS and try again.",
  'auth/missing-verification-code': "That code isn't right. Check the SMS and try again.",
  'auth/session-expired': 'That code has expired. Tap Resend Code.',
  'auth/code-expired': 'That code has expired. Tap Resend Code.',
  'auth/captcha-closed': 'Finish the picture check to get your code.',
  'auth/captcha-check-failed': "We couldn't check that you're a person. Reload the page and try again.",
  'auth/invalid-app-credential': "We couldn't check that you're a person. Reload the page and try again.",
  'auth/operation-not-allowed': "SMS sign-in isn't switched on for this number's country yet.",
  'auth/billing-not-enabled': "SMS sign-in isn't switched on yet: the Firebase project has no billing.",
  'auth/invalid-phone-number': "That number doesn't look right. Check it and try again.",
  'auth/too-many-requests': 'Too many tries. Wait a while and try again.',
  'auth/quota-exceeded': "We can't send codes right now. Try again later.",
};
/** Firebase's error codes in words people understand. The rare ones keep their code, for whoever has to fix it. */
export function plain(e: unknown, fallback: string): ApiError {
  if (e instanceof ApiError) return e;
  const code = (e as { code?: string }).code ?? '';
  if (code === 'auth/network-request-failed') return ApiError.network();
  const limited = code === 'auth/too-many-requests' || code === 'auth/quota-exceeded';
  return new ApiError(limited ? 429 : 400, limited ? 'RATE_LIMITED' : 'VALIDATION_FAILED', PLAIN[code] ?? (code ? `${fallback} (${code})` : fallback), !PLAIN[code], 'none');
}
