import { describe, expect, it } from 'vitest';

import { UploadFailedError } from '@zappyo/upload-client';

import { OFFLINE_MESSAGE } from '@/lib/form-messages';
import {
  ApiConflictError,
  ApiError,
  ApiNetworkError,
  ApiRateLimitedError,
} from '@/services/api-errors';

import {
  changedTermsVersion,
  createSubmissionErrorMessage,
  finishUploadsErrorMessage,
  INVALID_VERIFY_LINK_MESSAGE,
  isGameTypeRefusal,
  missingFilesMessage,
  NO_LONGER_TAKES_FILES_MESSAGE,
  resendErrorMessage,
  SUBMISSIONS_CLOSED_MESSAGE,
  TERMS_CHANGED_MESSAGE,
  UPLOAD_LINK_EXPIRED_MESSAGE,
  uploadErrorMessage,
} from './submission-messages';

type Code = NonNullable<ApiError['code']>;

function apiError(
  status: number,
  code: Code,
  extra: { details?: unknown; retryAfterSeconds?: number } = {},
): ApiError {
  const fields = {
    status,
    code,
    message: 'API text',
    requestId: null,
    details: extra.details ?? null,
    retryAfterSeconds: extra.retryAfterSeconds ?? null,
  };
  if (status === 429) {
    return new ApiRateLimitedError(fields);
  }
  return status === 409 ? new ApiConflictError(fields) : new ApiError(fields);
}

describe('createSubmissionErrorMessage', () => {
  it('says how long to wait when the address reached its daily submissions', () => {
    expect(
      createSubmissionErrorMessage(
        apiError(429, 'SUBMISSION_LIMIT_REACHED', { retryAfterSeconds: 3 * 3600 }),
      ),
    ).toBe(
      'You have sent as many games from this email address as we accept in one day. Try again in 3 hours.',
    );
  });

  it('gives the wait of any other rate limit', () => {
    expect(
      createSubmissionErrorMessage(apiError(429, 'RATE_LIMITED', { retryAfterSeconds: 120 })),
    ).toBe('Too many tries. Try again in 2 minutes.');
  });

  it('explains closed submissions, changed terms and a refused game type', () => {
    expect(createSubmissionErrorMessage(apiError(409, 'SUBMISSIONS_CLOSED'))).toBe(
      SUBMISSIONS_CLOSED_MESSAGE,
    );
    expect(createSubmissionErrorMessage(apiError(409, 'TERMS_CHANGED'))).toBe(
      TERMS_CHANGED_MESSAGE,
    );
    expect(createSubmissionErrorMessage(apiError(422, 'GAME_TYPE_NOT_ALLOWED'))).toBe(
      'We do not accept this type of game at the moment. Choose another type.',
    );
    expect(isGameTypeRefusal(apiError(422, 'GAME_TYPE_NOT_ALLOWED'))).toBe(true);
    expect(isGameTypeRefusal(apiError(409, 'TERMS_CHANGED'))).toBe(false);
  });

  it('falls back to the shared public-form messages', () => {
    expect(createSubmissionErrorMessage(new ApiNetworkError('/v1/submissions', { cause: 1 }))).toBe(
      OFFLINE_MESSAGE,
    );
  });
});

describe('changedTermsVersion', () => {
  it('reads the current version from a TERMS_CHANGED refusal only', () => {
    expect(
      changedTermsVersion(
        apiError(409, 'TERMS_CHANGED', { details: { currentVersion: 'developer-terms@r3' } }),
      ),
    ).toBe('developer-terms@r3');
    expect(changedTermsVersion(apiError(409, 'TERMS_CHANGED'))).toBe(null);
    expect(changedTermsVersion(apiError(409, 'SUBMISSIONS_CLOSED'))).toBe(null);
  });
});

describe('missingFilesMessage and finishUploadsErrorMessage', () => {
  it('names the missing required files', () => {
    expect(missingFilesMessage(['GAME_ZIP', 'ICON'])).toBe(
      'Add the game’s ZIP file and an icon before you send your game.',
    );
    expect(missingFilesMessage(['ICON'])).toBe('Add an icon before you send your game.');
  });

  it('reads the missing files of a SUBMISSION_FILES_MISSING refusal', () => {
    expect(
      finishUploadsErrorMessage(
        apiError(422, 'SUBMISSION_FILES_MISSING', { details: { missing: ['GAME_ZIP'] } }),
      ),
    ).toBe('Add the game’s ZIP file before you send your game.');
  });
});

describe('uploadErrorMessage', () => {
  it('shows the upload client’s own message, and the connection and rate-limit messages', () => {
    expect(uploadErrorMessage(new UploadFailedError('The upload stopped.'))).toBe(
      'The upload stopped.',
    );
    expect(uploadErrorMessage(new ApiNetworkError('/v1', { cause: 1 }))).toBe(OFFLINE_MESSAGE);
    expect(uploadErrorMessage(apiError(429, 'RATE_LIMITED', { retryAfterSeconds: 60 }))).toBe(
      'Too many tries. Try again in 1 minute.',
    );
  });

  it('explains an expired upload token, a file too large, the file limit and a closed submission', () => {
    expect(uploadErrorMessage(apiError(403, 'FORBIDDEN'))).toBe(UPLOAD_LINK_EXPIRED_MESSAGE);
    expect(uploadErrorMessage(apiError(413, 'UPLOAD_TOO_LARGE'))).toBe(
      'This file is larger than we accept. Choose a smaller one.',
    );
    expect(uploadErrorMessage(apiError(422, 'SUBMISSION_FILE_LIMIT'))).toBe(
      'This file cannot be added: you already have as many of this kind as we accept.',
    );
    expect(uploadErrorMessage(apiError(409, 'INVALID_STATE_TRANSITION'))).toBe(
      NO_LONGER_TAKES_FILES_MESSAGE,
    );
    expect(uploadErrorMessage(new Error('?'))).toBe(
      'The file could not be sent. Please try again.',
    );
  });
});

describe('resendErrorMessage', () => {
  it('explains a link that is not valid and an expired upload token', () => {
    expect(resendErrorMessage(apiError(400, 'INVALID_TOKEN'))).toBe(INVALID_VERIFY_LINK_MESSAGE);
    expect(resendErrorMessage(apiError(403, 'FORBIDDEN'))).toBe(UPLOAD_LINK_EXPIRED_MESSAGE);
    expect(resendErrorMessage(apiError(429, 'RATE_LIMITED', { retryAfterSeconds: 600 }))).toBe(
      'Too many tries. Try again in 10 minutes.',
    );
  });
});
