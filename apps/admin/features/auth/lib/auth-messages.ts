import { isApiError } from '@/services/api-error';

/*
 * The words the sign-in screens show (kyp/adminpanel/roles-and-permissions.md section 8). The screens
 * switch on the error code, never on the API's message.
 */

export const WRONG_CREDENTIALS_MESSAGE = 'Email or password is incorrect.';
export const WRONG_CODE_MESSAGE =
  'That code is not correct. Check the time on your phone and try again.';
const GENERIC_MESSAGE = 'We could not sign you in. Please try again.';

/** "Too many attempts. Try again in N minutes." — at least one minute. */
export function tooManyAttemptsMessage(retryAfterSeconds: number | null): string {
  const minutes = Math.max(1, Math.ceil((retryAfterSeconds ?? 60) / 60));
  return `Too many attempts. Try again in ${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}.`;
}

/**
 * The message for a failed sign-in step. `wrongMessage` is what `INVALID_CREDENTIALS` means on this
 * step (a wrong password, or a wrong code); `otherMessage` is for any other failure. A disabled or
 * locked account gets the same answer as a wrong password on purpose: the API never says which accounts
 * exist (backend auth-and-permissions.md).
 */
export function signInErrorMessage(
  error: unknown,
  wrongMessage: string,
  otherMessage: string = GENERIC_MESSAGE,
): string {
  if (!isApiError(error)) {
    return otherMessage;
  }
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
    case 'VALIDATION_ERROR':
      return wrongMessage;
    case 'RATE_LIMITED':
      return tooManyAttemptsMessage(error.retryAfterSeconds);
    case 'NETWORK_ERROR':
      return error.message;
    case 'MAINTENANCE_MODE':
    case 'SERVICE_UNAVAILABLE':
      return 'The admin panel is not available right now. Please try again in a few minutes.';
    default:
      return otherMessage;
  }
}
