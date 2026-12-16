/*
 * The admin panel's side of the shared upload client (`@zappyo/upload-client`, decisions AD-0009 and
 * 0028 section 8): the admin API's upload session calls, so `uploadFile` and `resumeFile` can send a file
 * straight to storage in parts. Slicing, retries, progress, pause, resume and cancel live in the package.
 */
import {
  resumeFile as resumeFileInParts,
  uploadFile as uploadFileInParts,
  type PartUploadOptions,
  type ReadSession,
  type UploadSessionApi,
} from '@zappyo/upload-client';
import {
  CompletedUploadSchema,
  MAX_SIGNED_URLS_PER_REQUEST,
  SignedUploadUrlSchema,
  UploadSessionDetailSchema,
  UploadSessionSchema,
  type CompletedUpload,
  type CreateUploadSessionBody,
} from '@zappyo/validation';
import { z } from 'zod';

import type { ApiClient } from './api-client';
import { isApiError } from './api-error';

/** The uploads this client sends: one file in parts (a ZIP or a media file). Folders are sent per file. */
export type SingleFileSessionBody = Exclude<CreateUploadSessionBody, { kind: 'FOLDER' }>;

export type UploadFileOptions = PartUploadOptions & {
  api: ApiClient;
  session: SingleFileSessionBody;
};

export type ResumeFileOptions = PartUploadOptions & { api: ApiClient; uploadSessionId: string };

/** A call to the admin API that got no answer: the upload may resume once the connection is back. */
export function isConnectionError(error: unknown): boolean {
  return isApiError(error, 'NETWORK_ERROR');
}

/** The admin API's upload session calls (kyp/backend/api-design.md, uploads), for the shared client. */
export function adminUploadSessionApi(
  api: ApiClient,
): UploadSessionApi<CompletedUpload> & { readSession: ReadSession } {
  return {
    maxPartsPerSigning: MAX_SIGNED_URLS_PER_REQUEST,
    isConnectionError,
    signParts: async (uploadSessionId, partNumbers, signal) => {
      const urls = await api.send(
        'POST',
        `/upload-sessions/${uploadSessionId}/parts`,
        z.array(SignedUploadUrlSchema),
        { body: { partNumbers }, signal },
      );
      return urls.map((url) => ({ partNumber: url.partNumber ?? 0, url: url.url }));
    },
    completeSession: (uploadSessionId, parts, signal) =>
      api.send('POST', `/upload-sessions/${uploadSessionId}/complete`, CompletedUploadSchema, {
        body: { parts },
        signal,
      }),
    abortSession: (uploadSessionId) =>
      api.sendWithoutData('DELETE', `/upload-sessions/${uploadSessionId}`),
    readSession: async (uploadSessionId, signal) => {
      const session = await api.get(
        `/upload-sessions/${uploadSessionId}`,
        UploadSessionDetailSchema,
        signal === undefined ? {} : { signal },
      );
      return { ...session, isOpen: session.status === 'OPEN' };
    },
  };
}

/** Uploads `file` and completes its session. Resolves with what the API created (a build or a media asset). */
export function uploadFile({
  api,
  session,
  ...options
}: UploadFileOptions): Promise<CompletedUpload> {
  return uploadFileInParts({
    ...options,
    api: {
      ...adminUploadSessionApi(api),
      openSession: (signal) =>
        api.send('POST', '/upload-sessions', UploadSessionSchema, {
          body: session,
          ...(signal === undefined ? {} : { signal }),
        }),
    },
  });
}

/**
 * Carries on with an open session after a pause or a lost connection: the parts storage already holds
 * are kept, the others are sent, then the session is completed.
 */
export function resumeFile({ api, ...options }: ResumeFileOptions): Promise<CompletedUpload> {
  return resumeFileInParts({ ...options, api: adminUploadSessionApi(api) });
}
