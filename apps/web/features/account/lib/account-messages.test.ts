import type { ErrorCode } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  ApiNetworkError,
  ApiRateLimitedError,
  ApiUnauthenticatedError,
} from '@/services/api-errors';

import {
  accountErrorMessage,
  EXPIRED_LINK_MESSAGE,
  WRONG_CREDENTIALS_MESSAGE,
} from './account-messages';

function fields(code: ErrorCode, status: number, retryAfterSeconds: number | null = null) {
  return { status, code, message: 'API text', requestId: null, details: null, retryAfterSeconds };
}

describe('accountErrorMessage', () => {
  it('says what went wrong without the API’s own text', () => {
    expect(
      accountErrorMessage(new ApiUnauthenticatedError(fields('INVALID_CREDENTIALS', 401)), {
        wrongMessage: WRONG_CREDENTIALS_MESSAGE,
      }),
    ).toBe(WRONG_CREDENTIALS_MESSAGE);
    expect(accountErrorMessage(new ApiUnauthenticatedError(fields('INVALID_TOKEN', 400)))).toBe(
      EXPIRED_LINK_MESSAGE,
    );
    expect(accountErrorMessage(new ApiRateLimitedError(fields('RATE_LIMITED', 429, 150)))).toBe(
      'Too many tries. Try again in 3 minutes.',
    );
    expect(
      accountErrorMessage(new ApiNetworkError('/v1/auth/login', { cause: new Error('offline') })),
    ).toBe('We could not reach Zappyo. Check your connection and try again.');
    expect(accountErrorMessage(new Error('x'))).toBe('Something went wrong. Please try again.');
  });
});
