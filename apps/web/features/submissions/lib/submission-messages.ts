import { SubmissionFileRoleSchema, type SubmissionFileRole } from '@zappyo/validation';
import { UploadFailedError } from '@zappyo/upload-client';
import { z } from 'zod';

import {
  GENERIC_MESSAGE,
  OFFLINE_MESSAGE,
  publicFormErrorMessage,
  tooManyTriesMessage,
  waitText,
} from '@/lib/form-messages';
import { ApiError, ApiNetworkError, ApiRateLimitedError } from '@/services/api-errors';

/*
 * What the developer pages say when the API refuses something (backend BE-0029, the error codes). They
 * switch on the error code, never on the API's own text.
 */

export const SUBMISSIONS_CLOSED_MESSAGE =
  'Game submissions have just closed, so your details were not sent. Please come back later.';
export const TERMS_CHANGED_MESSAGE =
  'The developer terms have changed. Read them again and tick the box to agree to the new version.';
export const GAME_TYPE_NOT_ALLOWED_MESSAGE =
  'We do not accept this type of game at the moment. Choose another type.';
export const UPLOAD_LINK_EXPIRED_MESSAGE =
  'The time allowed for uploading has run out. Open the newest link from our emails, or send the form again.';
export const NO_LONGER_TAKES_FILES_MESSAGE =
  'This submission no longer takes files. Open the newest link from our emails to see where it stands.';
const UPLOAD_GENERIC_MESSAGE = 'The file could not be sent. Please try again.';
const UPLOAD_TOO_LARGE_MESSAGE = 'This file is larger than we accept. Choose a smaller one.';
const FILE_LIMIT_MESSAGE =
  'This file cannot be added: you already have as many of this kind as we accept.';

/** The details of `409 TERMS_CHANGED`. */
const TermsChangedDetailsSchema = z.object({ currentVersion: z.string() });

/** The details of `422 SUBMISSION_FILES_MISSING`. */
const FilesMissingDetailsSchema = z.object({ missing: z.array(SubmissionFileRoleSchema) });

/** How a missing required file is named in "Add … before you send your game". */
const MISSING_FILE_NAMES: Readonly<Record<SubmissionFileRole, string>> = {
  GAME_ZIP: 'the game’s ZIP file',
  ICON: 'an icon',
  SCREENSHOT: 'a screenshot',
};

function isCode(error: unknown, code: string): error is ApiError {
  return error instanceof ApiError && error.code === code;
}

/** The terms version the API now asks for, when it refused the form's with `409 TERMS_CHANGED`. */
export function changedTermsVersion(error: unknown): string | null {
  if (!isCode(error, 'TERMS_CHANGED')) {
    return null;
  }
  const details = TermsChangedDetailsSchema.safeParse(error.details);
  return details.success ? details.data.currentVersion : null;
}

/** Whether the API refused the game type (`422 GAME_TYPE_NOT_ALLOWED`). */
export function isGameTypeRefusal(error: unknown): boolean {
  return isCode(error, 'GAME_TYPE_NOT_ALLOWED');
}

/** The message at the top of the submission form when creating the submission failed. */
export function createSubmissionErrorMessage(error: unknown): string {
  if (error instanceof ApiRateLimitedError && error.code === 'SUBMISSION_LIMIT_REACHED') {
    return `You have sent as many games from this email address as we accept in one day. Try again in ${waitText(error.retryAfterSeconds)}.`;
  }
  if (isCode(error, 'SUBMISSIONS_CLOSED')) {
    return SUBMISSIONS_CLOSED_MESSAGE;
  }
  if (isCode(error, 'TERMS_CHANGED')) {
    return TERMS_CHANGED_MESSAGE;
  }
  if (isCode(error, 'GAME_TYPE_NOT_ALLOWED')) {
    return GAME_TYPE_NOT_ALLOWED_MESSAGE;
  }
  return publicFormErrorMessage(error);
}

/** "Add the game’s ZIP file and an icon before you send your game." */
export function missingFilesMessage(missing: readonly SubmissionFileRole[]): string {
  const names = missing.map((role) => MISSING_FILE_NAMES[role]);
  const list =
    names.length <= 1
      ? names.join('')
      : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
  return `Add ${list} before you send your game.`;
}

/** The message for a file upload that stopped, or a file that could not be removed. */
export function uploadErrorMessage(error: unknown): string {
  if (error instanceof UploadFailedError) {
    return error.message;
  }
  if (error instanceof ApiNetworkError) {
    return OFFLINE_MESSAGE;
  }
  if (error instanceof ApiRateLimitedError) {
    return tooManyTriesMessage(error.retryAfterSeconds);
  }
  if (!(error instanceof ApiError)) {
    return UPLOAD_GENERIC_MESSAGE;
  }
  switch (error.code) {
    case 'FORBIDDEN':
      return UPLOAD_LINK_EXPIRED_MESSAGE;
    case 'UPLOAD_TOO_LARGE':
      return UPLOAD_TOO_LARGE_MESSAGE;
    case 'SUBMISSION_FILE_LIMIT':
      return FILE_LIMIT_MESSAGE;
    case 'INVALID_STATE_TRANSITION':
      return NO_LONGER_TAKES_FILES_MESSAGE;
    default:
      return UPLOAD_GENERIC_MESSAGE;
  }
}

/** The message when "Send for review" (uploads finished) was refused. */
export function finishUploadsErrorMessage(error: unknown): string {
  if (isCode(error, 'SUBMISSION_FILES_MISSING')) {
    const details = FilesMissingDetailsSchema.safeParse(error.details);
    return details.success ? missingFilesMessage(details.data.missing) : GENERIC_MESSAGE;
  }
  return uploadErrorMessage(error);
}

export const INVALID_VERIFY_LINK_MESSAGE =
  'This link is not valid, so we cannot send a new one. Open the whole link from our email, or submit your game again.';

/** The message when "Send the email again" was refused. */
export function resendErrorMessage(error: unknown): string {
  if (isCode(error, 'INVALID_TOKEN')) {
    return INVALID_VERIFY_LINK_MESSAGE;
  }
  if (isCode(error, 'FORBIDDEN')) {
    return UPLOAD_LINK_EXPIRED_MESSAGE;
  }
  return publicFormErrorMessage(error);
}
