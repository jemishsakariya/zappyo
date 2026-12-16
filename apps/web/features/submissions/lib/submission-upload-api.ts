/*
 * The website's side of the shared upload client (`@zappyo/upload-client`, decision 0028 section 8): the
 * public submission upload routes, authorised by the upload token, so `uploadFile` and `resumeFile` can send
 * a developer's file straight to quarantine storage in parts. Slicing, parallel parts, progress, retries,
 * pause, resume and cancel live in the package; no file byte passes through the website or the API.
 */
import {
  resumeFile,
  uploadFile,
  type OpenedUploadSession,
  type ReadSession,
  type UploadProgress,
  type UploadSessionApi,
} from '@zappyo/upload-client';
import {
  MAX_SIGNED_URLS_PER_REQUEST,
  SubmissionImageMimeTypeSchema,
  type CompletedSubmissionUpload,
  type CreateSubmissionUploadBody,
  type SubmissionFileRole,
} from '@zappyo/validation';

import { ApiNetworkError } from '@/services/api-errors';
import {
  abortSubmissionUpload,
  completeSubmissionUpload,
  openSubmissionUpload,
  readSubmissionUpload,
  signSubmissionUploadParts,
  type SubmissionUploadAccess,
} from '@/services/submissions.service';

/** How many parts of one file are sent at once. */
const CONCURRENT_PARTS = 3;

/** The file's own parts of an upload, with the callbacks the upload area follows. */
export type SubmissionFileTransfer = {
  access: SubmissionUploadAccess;
  file: File;
  signal: AbortSignal;
  onProgress: (progress: UploadProgress) => void;
  onSessionOpened: (session: OpenedUploadSession) => void;
};

/** A call to the API that got no answer: the upload may resume once the connection is back. */
export function isConnectionError(error: unknown): boolean {
  return error instanceof ApiNetworkError;
}

/** The public upload routes as the shared client calls them. */
export function submissionUploadApi(
  access: SubmissionUploadAccess,
): UploadSessionApi<CompletedSubmissionUpload> & { readSession: ReadSession } {
  return {
    maxPartsPerSigning: MAX_SIGNED_URLS_PER_REQUEST,
    isConnectionError,
    signParts: async (uploadSessionId, partNumbers, signal) => {
      const urls = await signSubmissionUploadParts(access, uploadSessionId, partNumbers, signal);
      return urls.map((url) => ({ partNumber: url.partNumber ?? 0, url: url.url }));
    },
    completeSession: (uploadSessionId, parts, signal) =>
      completeSubmissionUpload(access, uploadSessionId, [...parts], signal),
    abortSession: (uploadSessionId) => abortSubmissionUpload(access, uploadSessionId),
    readSession: async (uploadSessionId, signal) => {
      const session = await readSubmissionUpload(access, uploadSessionId, signal);
      return {
        id: session.id,
        partSizeBytes: session.partSizeBytes,
        partCount: session.partCount,
        isOpen: session.status === 'OPEN',
        uploadedParts: session.uploadedParts.map(({ partNumber, etag }) => ({ partNumber, etag })),
      };
    },
  };
}

/**
 * The body that opens a file's upload session. An image's type is the one the browser gave; the file
 * checks (`fileRefusal`) have already compared it with the allowed types, so the parse cannot fail there.
 */
export function uploadBodyFor(role: SubmissionFileRole, file: File): CreateSubmissionUploadBody {
  const fileName = file.name;
  const sizeBytes = file.size;
  return role === 'GAME_ZIP'
    ? { role, fileName, sizeBytes }
    : { role, fileName, sizeBytes, mimeType: SubmissionImageMimeTypeSchema.parse(file.type) };
}

/** Uploads one file of the submission as `role` and completes its session. */
export function uploadSubmissionFile({
  access,
  role,
  ...transfer
}: SubmissionFileTransfer & { role: SubmissionFileRole }): Promise<CompletedSubmissionUpload> {
  const body = uploadBodyFor(role, transfer.file);
  return uploadFile({
    ...transfer,
    resumable: true,
    concurrentParts: CONCURRENT_PARTS,
    api: {
      ...submissionUploadApi(access),
      openSession: (signal) => openSubmissionUpload(access, body, signal),
    },
  });
}

/** Carries on with an open session after a pause or a lost connection, from the parts storage holds. */
export function resumeSubmissionFile({
  access,
  uploadSessionId,
  ...transfer
}: SubmissionFileTransfer & { uploadSessionId: string }): Promise<CompletedSubmissionUpload> {
  return resumeFile({
    ...transfer,
    uploadSessionId,
    resumable: true,
    concurrentParts: CONCURRENT_PARTS,
    api: submissionUploadApi(access),
  });
}
