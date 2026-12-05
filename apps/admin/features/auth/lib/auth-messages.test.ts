import { describe, expect, it } from 'vitest';

import { ApiError } from '@/services/api-error';

import {
  signInErrorMessage,
  tooManyAttemptsMessage,
  WRONG_CREDENTIALS_MESSAGE,
} from './auth-messages';

function apiError(status: number, code: ApiError['code'], retryAfterSeconds?: number): ApiError {
  return new ApiError({
    status,
    code,
    message: 'internal words',
    requestId: 'r',
    retryAfterSeconds: retryAfterSeconds ?? null,
  });
}

describe('signInErrorMessage', () => {
  it('says the same thing for a wrong email or password', () => {
    expect(
      signInErrorMessage(apiError(401, 'INVALID_CREDENTIALS'), WRONG_CREDENTIALS_MESSAGE),
    ).toBe('Email or password is incorrect.');
  });

  it('tells how many minutes to wait after too many attempts', () => {
    expect(signInErrorMessage(apiError(429, 'RATE_LIMITED', 600), WRONG_CREDENTIALS_MESSAGE)).toBe(
      'Too many attempts. Try again in 10 minutes.',
    );
    expect(tooManyAttemptsMessage(5)).toBe('Too many attempts. Try again in 1 minute.');
    expect(tooManyAttemptsMessage(null)).toBe('Too many attempts. Try again in 1 minute.');
  });

  it('never shows the API message for an unexpected error', () => {
    expect(signInErrorMessage(apiError(500, 'INTERNAL_ERROR'), WRONG_CREDENTIALS_MESSAGE)).toBe(
      'We could not sign you in. Please try again.',
    );
    expect(signInErrorMessage(new Error('boom'), WRONG_CREDENTIALS_MESSAGE)).toBe(
      'We could not sign you in. Please try again.',
    );
  });
});
