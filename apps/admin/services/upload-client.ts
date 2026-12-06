/*
 * Sends one file straight from the browser to storage through an upload session (decision AD-0005;
 * our own client instead of Uppy, decision AD-0009). The API opens the session and chooses the part size,
 * signs each part's URL, and completes the upload only after checking every part and the size. The file's
 * bytes never pass through the API or the admin panel's server.
 *
 * Parts go one after another. A part that fails on the network or with a server error is sent again
 * after a pause; a part whose signed URL has expired is signed again. When the upload fails or is
 * cancelled, the session is deleted so its parts do not wait in quarantine until they expire.
 */
import {
  CompletedUploadSchema,
  MAX_SIGNED_URLS_PER_REQUEST,
  SignedUploadUrlSchema,
  UploadSessionSchema,
  type CompletedUpload,
  type CreateUploadSessionBody,
  type UploadSession,
} from '@zappyo/validation';
import { z } from 'zod';

import type { ApiClient } from './api-client';

/** A part upload that storage refused (`status`) or that never got an answer (`status` is `null`). */
export class PartUploadError extends Error {
  readonly status: number | null;

  constructor(status: number | null, message?: string) {
    super(
      message ??
        (status === null ? 'The connection failed.' : `Storage answered ${String(status)}.`),
    );
    this.name = 'PartUploadError';
    this.status = status;
  }
}

/** The upload could not finish; `message` is written for the admin. */
export class UploadFailedError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'UploadFailedError';
  }
}

/** Sends one part to its signed URL and returns the part's `ETag`. */
export type PartSender = (part: {
  url: string;
  body: Blob;
  signal: AbortSignal;
  /** Bytes of this part sent so far. */
  onProgress: (sentBytes: number) => void;
}) => Promise<string>;

export type UploadProgress = { sentBytes: number; totalBytes: number };

/** The uploads this client sends: one file in parts (a ZIP or a media file). Folders are sent per file. */
export type SingleFileSessionBody = Exclude<CreateUploadSessionBody, { kind: 'FOLDER' }>;

export type UploadFileOptions = {
  api: ApiClient;
  file: Blob;
  session: SingleFileSessionBody;
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
  /** Defaults to `sendPartWithXhr`; tests pass their own. */
  sendPart?: PartSender;
  /** The pauses before each new try of a failed part; one try per entry. */
  retryDelaysMs?: readonly number[];
  /** Waits `milliseconds`; ends early with the abort reason. Tests pass one that does not wait. */
  wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
};

export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [1_000, 3_000, 9_000];

const FAILED_MESSAGE = 'The file could not be sent. Check your connection and try again.';
const NO_ETAG_MESSAGE =
  'Storage did not confirm the upload. Its CORS rule must expose the ETag header (AD-0005).';

/** Network trouble or a server error can pass; a refused request (4xx) will be refused again. */
function isWorthRetrying(error: PartUploadError): boolean {
  return (
    error.status === null || error.status === 408 || error.status === 429 || error.status >= 500
  );
}

/** Why the upload stopped: the abort reason, or a plain `AbortError`. */
function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The upload was cancelled.', 'AbortError');
}

/** Waits `milliseconds`, or rejects with the abort reason as soon as `signal` aborts. */
export function waitFor(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, milliseconds);
    function stop(): void {
      clearTimeout(timer);
      reject(abortError(signal));
    }
    signal.addEventListener('abort', stop, { once: true });
  });
}

/** The part with `partNumber` (counted from 1) of a file cut into parts of `partSize` bytes. */
export function partOf(file: Blob, partSize: number, partNumber: number): Blob {
  const start = (partNumber - 1) * partSize;
  return file.slice(start, Math.min(start + partSize, file.size));
}

/** Uploads `file` and completes its session. Resolves with what the API created (a build or a media asset). */
export async function uploadFile({
  api,
  file,
  session: body,
  signal = new AbortController().signal,
  onProgress,
  sendPart = sendPartWithXhr,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  wait = waitFor,
}: UploadFileOptions): Promise<CompletedUpload> {
  const session = await api.send('POST', '/upload-sessions', UploadSessionSchema, { body, signal });
  try {
    const etags = await sendParts(session);
    signal.throwIfAborted();
    const parts = [...etags.entries()]
      .sort(([first], [second]) => first - second)
      .map(([partNumber, etag]) => ({ partNumber, etag }));
    return await api.send(
      'POST',
      `/upload-sessions/${session.id}/complete`,
      CompletedUploadSchema,
      { body: { parts }, signal },
    );
  } catch (error) {
    // Best effort: an open session would otherwise keep its parts until it expires.
    await api.sendWithoutData('DELETE', `/upload-sessions/${session.id}`).catch(() => undefined);
    throw error;
  }

  async function sign(sessionId: string, partNumbers: number[]): Promise<Map<number, string>> {
    const urls = await api.send(
      'POST',
      `/upload-sessions/${sessionId}/parts`,
      z.array(SignedUploadUrlSchema),
      { body: { partNumbers }, signal },
    );
    return new Map(urls.map((url) => [url.partNumber ?? 0, url.url]));
  }

  async function sendParts(opened: UploadSession): Promise<Map<number, string>> {
    const { partSizeBytes, partCount } = opened;
    if (partSizeBytes === null || partCount === null) {
      throw new UploadFailedError('This upload is not sent in parts.');
    }
    const sentByPart = new Map<number, number>();
    const report = (partNumber: number, sentBytes: number): void => {
      sentByPart.set(partNumber, sentBytes);
      const sentBytesInAll = [...sentByPart.values()].reduce((sum, each) => sum + each, 0);
      onProgress?.({ sentBytes: sentBytesInAll, totalBytes: file.size });
    };
    report(1, 0);

    const etags = new Map<number, string>();
    const partNumbers = Array.from({ length: partCount }, (_, index) => index + 1);
    for (let start = 0; start < partNumbers.length; start += MAX_SIGNED_URLS_PER_REQUEST) {
      const batch = partNumbers.slice(start, start + MAX_SIGNED_URLS_PER_REQUEST);
      const urls = await sign(opened.id, batch);
      for (const partNumber of batch) {
        const body = partOf(file, partSizeBytes, partNumber);
        etags.set(partNumber, await sendOnePart(opened.id, partNumber, body, urls));
      }
    }
    return etags;

    async function sendOnePart(
      sessionId: string,
      partNumber: number,
      body: Blob,
      urls: Map<number, string>,
    ): Promise<string> {
      let url = urls.get(partNumber);
      let signedAgain = false;
      let tries = 0;
      for (;;) {
        if (url === undefined) {
          throw new UploadFailedError(FAILED_MESSAGE);
        }
        try {
          return await sendPart({
            url,
            body,
            signal,
            onProgress: (sentBytes) => {
              report(partNumber, sentBytes);
            },
          });
        } catch (error) {
          report(partNumber, 0);
          if (signal.aborted || !(error instanceof PartUploadError)) {
            throw error;
          }
          // A signed URL lives a short while; one that ran out is refused with 403.
          if (error.status === 403 && !signedAgain) {
            signedAgain = true;
            url = (await sign(sessionId, [partNumber])).get(partNumber);
            continue;
          }
          const delay = retryDelaysMs[tries];
          if (!isWorthRetrying(error) || delay === undefined) {
            throw new UploadFailedError(FAILED_MESSAGE, { cause: error });
          }
          tries += 1;
          await wait(delay, signal);
        }
      }
    }
  }
}

/** Sends a part with `XMLHttpRequest`, which, unlike `fetch`, reports upload progress. */
export const sendPartWithXhr: PartSender = ({ url, body, signal, onProgress }) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError(signal));
      return;
    }
    const request = new XMLHttpRequest();
    const abort = (): void => {
      request.abort();
    };
    const finish = (): void => {
      signal.removeEventListener('abort', abort);
    };
    request.open('PUT', url);
    request.upload.addEventListener('progress', (event) => {
      onProgress(event.loaded);
    });
    request.addEventListener('load', () => {
      finish();
      if (request.status < 200 || request.status > 299) {
        reject(new PartUploadError(request.status));
        return;
      }
      const etag = request.getResponseHeader('ETag');
      if (etag === null || etag === '') {
        reject(new UploadFailedError(NO_ETAG_MESSAGE));
        return;
      }
      resolve(etag);
    });
    request.addEventListener('error', () => {
      finish();
      reject(new PartUploadError(null));
    });
    request.addEventListener('abort', () => {
      finish();
      reject(abortError(signal));
    });
    signal.addEventListener('abort', abort, { once: true });
    request.send(body);
  });
