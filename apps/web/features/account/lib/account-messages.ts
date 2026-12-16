import { ApiError, ApiNetworkError } from '@/services/api-errors';

/*
 * The words the account pages show when the API refuses something. They switch on the error code, never
 * on the API's own text, and never say whether an email has an account (backend BE-0020).
 */

export const WRONG_CREDENTIALS_MESSAGE = 'The email or password is not right.';
export const WRONG_PASSWORD_MESSAGE = 'That password is not right.';
export const EXPIRED_LINK_MESSAGE = 'This link has expired or was already used. Ask for a new one.';
const OFFLINE_MESSAGE = 'We could not reach Zappyo. Check your connection and try again.';
const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

/** "Too many tries. Try again in N minutes." — at least one minute. */
export function tooManyTriesMessage(retryAfterSeconds: number | null): string {
  const minutes = Math.max(1, Math.ceil((retryAfterSeconds ?? 60) / 60));
  return `Too many tries. Try again in ${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}

/**
 * The message for a refused account request. `wrongMessage` is what a `401` means on this form (a wrong
 * email or password); `badLinkMessage` what `INVALID_TOKEN` means (an emailed link that no longer works).
 */
export function accountErrorMessage(
  error: unknown,
  { wrongMessage = GENERIC_MESSAGE, badLinkMessage = EXPIRED_LINK_MESSAGE } = {},
): string {
  if (error instanceof ApiNetworkError) {
    return OFFLINE_MESSAGE;
  }
  if (!(error instanceof ApiError)) {
    return GENERIC_MESSAGE;
  }
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return wrongMessage;
    case 'INVALID_TOKEN':
      return badLinkMessage;
    case 'RATE_LIMITED':
      return tooManyTriesMessage(error.retryAfterSeconds);
    case 'REGISTRATION_CLOSED':
      return 'New accounts are not open right now.';
    case 'BOT_CHECK_FAILED':
      return 'The security check did not pass. It runs again: wait for it, then try again.';
    case 'BOT_CHECK_UNAVAILABLE':
      return 'The security check could not be confirmed just now. Please try again in a moment.';
    default:
      return GENERIC_MESSAGE;
  }
}
