import {
  CompletedSubmissionUploadSchema,
  CreatedSubmissionSchema,
  dataOf,
  DEVELOPER_TERMS_PAGE_SLUG,
  PublicSubmissionStatusSchema,
  SignedUploadUrlsSchema,
  SUBMISSION_TOKEN_HEADER,
  SubmissionsConfigSchema,
  SubmissionStatusResultSchema,
  SubmissionUploadSessionDetailSchema,
  SubmissionUploadSessionSchema,
  SubmissionUploadTokenSchema,
  VerificationResentSchema,
  VerifiedSubmissionSchema,
  type CompletedSubmissionUpload,
  type CompleteSubmissionUploadBody,
  type CreatedSubmission,
  type CreateSubmissionBody,
  type CreateSubmissionUploadBody,
  type PublicSubmissionStatus,
  type ResendSubmissionVerificationBody,
  type SignedUploadUrl,
  type SubmissionsConfig,
  type SubmissionStatusResult,
  type SubmissionUploadSession,
  type SubmissionUploadSessionDetail,
  type SubmissionUploadToken,
  type VerifiedSubmission,
} from '@zappyo/validation';
import { z } from 'zod';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';

/*
 * Developer submissions (`/v1/submissions…`, backend P6-BE-03 to P6-BE-10; decision 0028). The form's
 * settings are read on the server; everything else runs in the browser. The developer has no account:
 * the upload routes take the upload token in the `x-submission-token` header, the others take their
 * emailed token in the body, never in an address, so no token is logged.
 */

const ConfigResponseSchema = dataOf(SubmissionsConfigSchema);
const CreatedResponseSchema = dataOf(CreatedSubmissionSchema);
const VerifiedResponseSchema = dataOf(VerifiedSubmissionSchema);
const ResentResponseSchema = dataOf(VerificationResentSchema);
const StatusResponseSchema = dataOf(PublicSubmissionStatusSchema);
const UploadTokenResponseSchema = dataOf(SubmissionUploadTokenSchema);
const StatusResultResponseSchema = dataOf(SubmissionStatusResultSchema);
const UploadSessionResponseSchema = dataOf(SubmissionUploadSessionSchema);
const UploadSessionDetailResponseSchema = dataOf(SubmissionUploadSessionDetailSchema);
const CompletedResponseSchema = dataOf(CompletedSubmissionUploadSchema);
/** `204 No Content`: no body at all. */
const NoContentSchema = z.undefined();

/**
 * Whether submissions are open, the terms version the form must send back and the file limits. Cached
 * under `settings` (a save of the `submissions` group, and the terms page appearing or leaving) and the
 * terms page's own tag (a new revision is a new version).
 */
export async function getSubmissionsConfig(): Promise<SubmissionsConfig> {
  const response = await apiRequest('/v1/submissions/config', {
    schema: ConfigResponseSchema,
    cache: {
      tags: [cacheTags.settings(), cacheTags.page(DEVELOPER_TERMS_PAGE_SLUG)],
      revalidateSeconds: CACHE_LIFETIME_SECONDS.list,
    },
  });
  return response.data;
}

/**
 * Creates the submission. `idempotencyKey` stays the same while the same form is retried, so a double
 * click or a retry creates one submission (decision 0028 section 4). The answer's upload token is kept in
 * memory only.
 */
export async function createSubmission(
  body: CreateSubmissionBody,
  idempotencyKey: string,
): Promise<CreatedSubmission> {
  const response = await apiRequest('/v1/submissions', {
    schema: CreatedResponseSchema,
    method: 'POST',
    body,
    idempotencyKey,
  });
  return response.data;
}

/** Confirms the developer's email with the token of the emailed link. */
export async function verifySubmissionEmail(token: string): Promise<VerifiedSubmission> {
  const response = await apiRequest('/v1/submissions/verify-email', {
    schema: VerifiedResponseSchema,
    method: 'POST',
    body: { token },
  });
  return response.data;
}

/** Sends the verification email again: by an old link's token, or by the submission and upload token. */
export async function resendSubmissionVerification(
  body: ResendSubmissionVerificationBody,
): Promise<void> {
  await apiRequest('/v1/submissions/resend-verification', {
    schema: ResentResponseSchema,
    method: 'POST',
    body,
  });
}

/** Where the submission stands, with the emailed status token. */
export async function getSubmissionStatus(token: string): Promise<PublicSubmissionStatus> {
  const response = await apiRequest('/v1/submissions/status', {
    schema: StatusResponseSchema,
    method: 'POST',
    body: { token },
  });
  return response.data;
}

/** A fresh upload token while changes are requested. */
export async function getNewUploadToken(token: string): Promise<SubmissionUploadToken> {
  const response = await apiRequest('/v1/submissions/status/upload-token', {
    schema: UploadTokenResponseSchema,
    method: 'POST',
    body: { token },
  });
  return response.data;
}

// ── Uploads, with the upload token ──────────────────────────────────────────────────────────────────

/** The submission and the upload token every upload call is made with. */
export type SubmissionUploadAccess = { submissionId: string; uploadToken: string };

function uploadPath({ submissionId }: SubmissionUploadAccess, rest: string): string {
  return `/v1/submissions/${encodeURIComponent(submissionId)}${rest}`;
}

function tokenHeader({ uploadToken }: SubmissionUploadAccess): Record<string, string> {
  return { [SUBMISSION_TOKEN_HEADER]: uploadToken };
}

function sessionPath(access: SubmissionUploadAccess, uploadSessionId: string, rest = ''): string {
  return uploadPath(access, `/upload-sessions/${encodeURIComponent(uploadSessionId)}${rest}`);
}

/** Opens the upload session of one file; the API chooses the part size. */
export async function openSubmissionUpload(
  access: SubmissionUploadAccess,
  body: CreateSubmissionUploadBody,
  signal?: AbortSignal,
): Promise<SubmissionUploadSession> {
  const response = await apiRequest(uploadPath(access, '/upload-sessions'), {
    schema: UploadSessionResponseSchema,
    method: 'POST',
    body,
    headers: tokenHeader(access),
    ...(signal === undefined ? {} : { signal }),
  });
  return response.data;
}

/** An open upload and the parts that already arrived, to resume it. */
export async function readSubmissionUpload(
  access: SubmissionUploadAccess,
  uploadSessionId: string,
  signal?: AbortSignal,
): Promise<SubmissionUploadSessionDetail> {
  const response = await apiRequest(sessionPath(access, uploadSessionId), {
    schema: UploadSessionDetailResponseSchema,
    headers: tokenHeader(access),
    ...(signal === undefined ? {} : { signal }),
  });
  return response.data;
}

/** Signed `PUT` URLs for these parts, on the storage host. */
export async function signSubmissionUploadParts(
  access: SubmissionUploadAccess,
  uploadSessionId: string,
  partNumbers: readonly number[],
  signal: AbortSignal,
): Promise<SignedUploadUrl[]> {
  const response = await apiRequest(sessionPath(access, uploadSessionId, '/parts'), {
    schema: SignedUploadUrlsSchema,
    method: 'POST',
    body: { partNumbers },
    headers: tokenHeader(access),
    signal,
  });
  return response.data;
}

/** Finishes an upload: the file becomes part of the submission. */
export async function completeSubmissionUpload(
  access: SubmissionUploadAccess,
  uploadSessionId: string,
  parts: CompleteSubmissionUploadBody['parts'],
  signal: AbortSignal,
): Promise<CompletedSubmissionUpload> {
  const response = await apiRequest(sessionPath(access, uploadSessionId, '/complete'), {
    schema: CompletedResponseSchema,
    method: 'POST',
    body: { parts },
    headers: tokenHeader(access),
    signal,
  });
  return response.data;
}

/** Cancels an upload and deletes what arrived. */
export async function abortSubmissionUpload(
  access: SubmissionUploadAccess,
  uploadSessionId: string,
): Promise<void> {
  await apiRequest(sessionPath(access, uploadSessionId), {
    schema: NoContentSchema,
    method: 'DELETE',
    headers: tokenHeader(access),
  });
}

/** Removes an uploaded file while the submission still takes files. */
export async function removeSubmissionFile(
  access: SubmissionUploadAccess,
  fileId: string,
): Promise<void> {
  await apiRequest(uploadPath(access, `/files/${encodeURIComponent(fileId)}`), {
    schema: NoContentSchema,
    method: 'DELETE',
    headers: tokenHeader(access),
  });
}

/** Every file is uploaded: the API checks the required ones and starts the scan once the email is confirmed. */
export async function finishSubmissionUploads(
  access: SubmissionUploadAccess,
): Promise<SubmissionStatusResult> {
  const response = await apiRequest(uploadPath(access, '/uploads-finished'), {
    schema: StatusResultResponseSchema,
    method: 'POST',
    headers: tokenHeader(access),
  });
  return response.data;
}
