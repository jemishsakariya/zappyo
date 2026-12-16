import type { ErrorCode } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  ApiError,
  ApiForbiddenError,
  ApiNetworkError,
  ApiRateLimitedError,
  ApiValidationError,
} from '@/services/api-errors';

import {
  BOT_CHECK_REFUSED_MESSAGE,
  fieldIssuesOf,
  isBotCheckRefusal,
  OFFLINE_MESSAGE,
  publicFormErrorMessage,
  tooManyTriesMessage,
} from './form-messages';

function fields(
  code: ErrorCode,
  status: number,
  {
    retryAfterSeconds = null,
    details = null,
  }: { retryAfterSeconds?: number | null; details?: unknown } = {},
) {
  return { status, code, message: 'API text', requestId: null, details, retryAfterSeconds };
}

describe('tooManyTriesMessage', () => {
  it('says how long to wait, rounded up, in minutes or hours', () => {
    expect(tooManyTriesMessage(30)).toBe('Too many tries. Try again in 1 minute.');
    expect(tooManyTriesMessage(150)).toBe('Too many tries. Try again in 3 minutes.');
    expect(tooManyTriesMessage(3_600)).toBe('Too many tries. Try again in 1 hour.');
    expect(tooManyTriesMessage(86_000)).toBe('Too many tries. Try again in 24 hours.');
    expect(tooManyTriesMessage(null)).toBe('Too many tries. Try again in 1 minute.');
  });
});

describe('publicFormErrorMessage', () => {
  it('names the wait of a 429', () => {
    const error = new ApiRateLimitedError(
      fields('RATE_LIMITED', 429, { retryAfterSeconds: 1_200 }),
    );
    expect(publicFormErrorMessage(error)).toBe('Too many tries. Try again in 20 minutes.');
  });

  it('says what went wrong without the API’s own text', () => {
    expect(publicFormErrorMessage(new ApiForbiddenError(fields('BOT_CHECK_FAILED', 403)))).toBe(
      BOT_CHECK_REFUSED_MESSAGE,
    );
    expect(publicFormErrorMessage(new ApiNetworkError('/v1/contact', { cause: null }))).toBe(
      OFFLINE_MESSAGE,
    );
    expect(publicFormErrorMessage(new ApiError(fields('INTERNAL_ERROR', 500)))).toBe(
      'Something went wrong. Please try again.',
    );
  });
});

describe('isBotCheckRefusal', () => {
  it('is true only for the bot check’s own refusals', () => {
    expect(isBotCheckRefusal(new ApiForbiddenError(fields('BOT_CHECK_FAILED', 403)))).toBe(true);
    expect(isBotCheckRefusal(new ApiError(fields('BOT_CHECK_UNAVAILABLE', 503)))).toBe(true);
    expect(isBotCheckRefusal(new ApiError(fields('RATE_LIMITED', 429)))).toBe(false);
  });
});

describe('fieldIssuesOf', () => {
  it('gives the field problems of a 400 with the body’s field names', () => {
    const error = new ApiValidationError(
      fields('VALIDATION_ERROR', 400, {
        details: [
          { path: 'body.email', message: 'Must be a valid email address.' },
          { path: 'inquiryType', message: 'Choose one of the listed topics.' },
        ],
      }),
    );
    expect(fieldIssuesOf(error)).toEqual([
      { path: 'email', message: 'Must be a valid email address.' },
      { path: 'inquiryType', message: 'Choose one of the listed topics.' },
    ]);
  });

  it('is empty for any other answer', () => {
    expect(fieldIssuesOf(new ApiRateLimitedError(fields('RATE_LIMITED', 429)))).toEqual([]);
    expect(fieldIssuesOf(new ApiValidationError(fields('VALIDATION_ERROR', 400)))).toEqual([]);
  });
});
