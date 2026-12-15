import { describe, expect, it } from 'vitest';

import { ApiError } from '@/services/api-error';

import { PlayerFormSchema, withFormFieldNames } from './player-settings';

describe('the player settings form', () => {
  it('takes the limits the API takes', () => {
    expect(
      PlayerFormSchema.safeParse({ ratingMinimumVotes: 0, progressMaxBytes: 1024 }).success,
    ).toBe(true);
    expect(
      PlayerFormSchema.safeParse({ ratingMinimumVotes: 10_000, progressMaxBytes: 16_384 }).success,
    ).toBe(true);
    expect(
      PlayerFormSchema.safeParse({ ratingMinimumVotes: -1, progressMaxBytes: 1024 }).success,
    ).toBe(false);
    expect(
      PlayerFormSchema.safeParse({ ratingMinimumVotes: 0, progressMaxBytes: 16_385 }).success,
    ).toBe(false);
  });

  it('gives a 400 back with the form’s field names, and leaves other errors as they are', () => {
    const refused = new ApiError({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Some settings are not valid.',
      requestId: 'req-1',
      details: [{ path: 'values.ratingMinimumVotes', message: 'Too many.' }],
    });
    const renamed = withFormFieldNames(refused);
    expect(renamed).toBeInstanceOf(ApiError);
    expect(renamed instanceof ApiError ? renamed.details : null).toEqual([
      { path: 'ratingMinimumVotes', message: 'Too many.' },
    ]);
    const stale = new ApiError({
      status: 409,
      code: 'STALE_UPDATE',
      message: 'Stale.',
      requestId: 'req-2',
    });
    expect(withFormFieldNames(stale)).toBe(stale);
  });
});
