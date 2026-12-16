/*
 * Sends a game build as a folder, file by file, straight from the browser to storage through a `FOLDER`
 * upload session (kyp/backend/game-pipeline.md section 4; P2-BE-06). The session opens with the manifest
 * (every path and size), the API signs up to 100 paths at a time, each file goes in one `PUT` as
 * `application/octet-stream`, and the session completes with `{}` once every file is there.
 *
 * Like `uploadFile` with `resumable`, a pause or a lost connection keeps the session open: `resumeFolder`
 * skips the files storage already holds. Any other stop, and a cancel, deletes the session.
 */
import {
  asConnectionLost,
  DEFAULT_RETRY_DELAYS_MS,
  keepsSession,
  NOT_RESUMABLE_MESSAGE,
  sendPartWithXhr,
  sendWithRetries,
  UploadFailedError,
  waitFor,
  type OpenedUploadSession,
  type PartSender,
  type UploadProgress,
  type Wait,
} from '@zappyo/upload-client';
import {
  CompletedUploadSchema,
  MAX_SIGNED_URLS_PER_REQUEST,
  SignedUploadUrlSchema,
  UploadSessionDetailSchema,
  UploadSessionSchema,
  type CompletedUpload,
  type UploadSession,
} from '@zappyo/validation';
import { z } from 'zod';

import type { ApiClient } from './api-client';
import { isConnectionError } from './upload-client';

/** The content type every folder file is signed for: storage keeps the bytes as they are. */
export const FOLDER_FILE_CONTENT_TYPE = 'application/octet-stream';

/** One file of the folder: its path as the browser gives it (starting with the folder's name). */
export type FolderFile = { relativePath: string; file: Blob };

type FolderUploadOptions = {
  api: ApiClient;
  files: readonly FolderFile[];
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
  onSessionOpened?: (session: OpenedUploadSession) => void;
  /** Defaults to `sendPartWithXhr`; tests pass their own. */
  sendPart?: PartSender;
  retryDelaysMs?: readonly number[];
  wait?: Wait;
};

export type UploadFolderOptions = FolderUploadOptions & {
  gameId: string;
  /** The folder's name, for the build history. */
  folderName: string;
};

export type ResumeFolderOptions = FolderUploadOptions & { uploadSessionId: string };

/** Opens a folder session for the game, sends every file and completes it. Resolves with the new build. */
export async function uploadFolder(options: UploadFolderOptions): Promise<CompletedUpload> {
  const { api, gameId, folderName, files, signal, onSessionOpened } = options;
  const session = await api.send('POST', '/upload-sessions', UploadSessionSchema, {
    body: {
      purpose: 'GAME_BUILD',
      kind: 'FOLDER',
      gameId,
      fileName: folderName,
      manifest: files.map(({ relativePath, file }) => ({ relativePath, sizeBytes: file.size })),
    },
    ...(signal === undefined ? {} : { signal }),
  });
  onSessionOpened?.(session);
  return finishFolder(options, session, new Set());
}

/** Carries on with an open folder session: the files storage already holds are not sent again. */
export async function resumeFolder(options: ResumeFolderOptions): Promise<CompletedUpload> {
  const { api, uploadSessionId, signal, onSessionOpened } = options;
  const session = await api
    .get(`/upload-sessions/${uploadSessionId}`, UploadSessionDetailSchema, {
      ...(signal === undefined ? {} : { signal }),
    })
    .catch((error: unknown) => {
      throw asConnectionLost(error, uploadSessionId, isConnectionError);
    });
  if (session.status !== 'OPEN') {
    throw new UploadFailedError(NOT_RESUMABLE_MESSAGE);
  }
  onSessionOpened?.(session);
  return finishFolder(options, session, new Set(session.uploadedFiles));
}

async function finishFolder(
  {
    api,
    files,
    signal = new AbortController().signal,
    onProgress,
    sendPart = sendPartWithXhr,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
    wait = waitFor,
  }: FolderUploadOptions,
  session: UploadSession,
  arrived: ReadonlySet<string>,
): Promise<CompletedUpload> {
  const totalBytes = files.reduce((sum, { file }) => sum + file.size, 0);
  const sentByPath = new Map<string, number>();
  const report = (relativePath: string, sentBytes: number): void => {
    sentByPath.set(relativePath, sentBytes);
    const sentBytesInAll = [...sentByPath.values()].reduce((sum, each) => sum + each, 0);
    onProgress?.({ sentBytes: sentBytesInAll, totalBytes });
  };

  try {
    for (const { relativePath, file } of files) {
      if (arrived.has(relativePath)) {
        sentByPath.set(relativePath, file.size);
      }
    }
    const missing = files.filter(({ relativePath }) => !arrived.has(relativePath));
    report(missing[0]?.relativePath ?? '', 0);
    for (let start = 0; start < missing.length; start += MAX_SIGNED_URLS_PER_REQUEST) {
      const batch = missing.slice(start, start + MAX_SIGNED_URLS_PER_REQUEST);
      const urls = await sign(batch.map(({ relativePath }) => relativePath));
      for (const { relativePath, file } of batch) {
        await sendWithRetries({
          url: urls.get(relativePath),
          send: (url) =>
            sendPart({
              url,
              body: file,
              signal,
              contentType: FOLDER_FILE_CONTENT_TYPE,
              onProgress: (sentBytes) => {
                report(relativePath, sentBytes);
              },
            }),
          resign: async () => (await sign([relativePath])).get(relativePath),
          onFailedTry: () => {
            report(relativePath, 0);
          },
          uploadSessionId: session.id,
          signal,
          retryDelaysMs,
          wait,
        });
        report(relativePath, file.size);
      }
    }
    signal.throwIfAborted();
    return await api
      .send('POST', `/upload-sessions/${session.id}/complete`, CompletedUploadSchema, {
        body: {},
        signal,
      })
      .catch((error: unknown) => {
        throw asConnectionLost(error, session.id, isConnectionError);
      });
  } catch (error) {
    if (!keepsSession(error, signal)) {
      // Best effort: an open session would otherwise keep its files until it expires.
      await api.sendWithoutData('DELETE', `/upload-sessions/${session.id}`).catch(() => undefined);
    }
    throw error;
  }

  async function sign(relativePaths: string[]): Promise<Map<string, string>> {
    const urls = await api
      .send('POST', `/upload-sessions/${session.id}/parts`, z.array(SignedUploadUrlSchema), {
        body: { relativePaths },
        signal,
      })
      .catch((error: unknown) => {
        throw asConnectionLost(error, session.id, isConnectionError);
      });
    return new Map(urls.map((url) => [url.relativePath ?? '', url.url]));
  }
}
