/**
 * The developer's tokens (decision 0028 section 5): 32 random bytes in base64url, given out once; only
 * their SHA-256 is stored. `UPLOAD` (24 hours) authorises the upload routes, `EMAIL_VERIFY` (24 hours,
 * single use) confirms the email, `STATUS` (180 days) opens the status page and is in every developer
 * email. A fresh `STATUS` token is made for each email, so no email needs a token kept in plain text.
 *
 * Also the links the emails carry: `{web}/submit-game/verify?token=…`, `{web}/submit-game/status?token=…`
 * (the website pages take the token out of the address bar at once) and `{admin}/submissions/{id}`.
 */
import type { Transaction } from '@zappyo/database';
import type { SubmissionTokenPurpose } from '@zappyo/validation';

import { generateToken, sha256Hex } from '../../common/crypto/index.js';
import { createToken } from './submissions.repository.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** How long each kind of token works. */
export const SUBMISSION_TOKEN_LIFETIMES_MS: Readonly<Record<SubmissionTokenPurpose, number>> = {
  UPLOAD: 24 * HOUR_MS,
  EMAIL_VERIFY: 24 * HOUR_MS,
  STATUS: 180 * DAY_MS,
};

export interface IssuedSubmissionToken {
  id: string;
  /** The token itself: given to the developer, never stored. */
  token: string;
  expiresAt: Date;
}

export function hashSubmissionToken(token: string): string {
  return sha256Hex(token);
}

/** Makes a token of this kind for the submission and stores its hash. */
export async function issueSubmissionToken(
  transaction: Transaction,
  submissionId: string,
  purpose: SubmissionTokenPurpose,
  now: Date,
): Promise<IssuedSubmissionToken> {
  const token = generateToken();
  const expiresAt = new Date(now.getTime() + SUBMISSION_TOKEN_LIFETIMES_MS[purpose]);
  const { id } = await createToken(transaction, {
    submissionId,
    purpose,
    tokenHash: hashSubmissionToken(token),
    expiresAt,
  });
  return { id, token, expiresAt };
}

function withToken(origin: string, path: string, token: string): string {
  const url = new URL(path, origin);
  url.searchParams.set('token', token);
  return url.toString();
}

export function verifyEmailUrl(webOrigin: string, token: string): string {
  return withToken(webOrigin, '/submit-game/verify', token);
}

export function submissionStatusUrl(webOrigin: string, token: string): string {
  return withToken(webOrigin, '/submit-game/status', token);
}

/** The admin panel's review page of a submission. */
export function submissionReviewUrl(adminOrigin: string, submissionId: string): string {
  return new URL(`/submissions/${submissionId}`, adminOrigin).toString();
}
