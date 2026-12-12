/*
 * Sends one file straight from the browser to storage through an upload session (decision AD-0005;
 * our own client instead of Uppy, decision AD-0009). The API opens the session and chooses the part size,
 * signs each part's URL, and completes the upload only after checking every part and the size. The file's
 * bytes never pass through the API or the admin panel's server.
 *
 * Parts go one after another. A part that fails on the network or with a server error is sent again
 * after a pause; a part whose signed URL has expired is signed again. When the upload fails or is
 * cancelled, the session is deleted so its parts do not wait in quarantine until they expire.
 *
 * Two stops keep the session open instead, so `resumeFile` can carry on from the parts it holds: a pause
 * (the signal aborted with `UploadPausedError`) and a lost connection (`ConnectionLostError`, after every
 * retry of a part failed without an answer).
 */
import {
  CompletedUploadSchema,
  MAX_SIGNED_URLS_PER_REQUEST,
  SignedUploadUrlSchema,
  UploadSessionSchema,
  type CompletedUpload,
  UploadSessionDetailSchema,
  type CreateUploadSessionBody,
  type UploadSession,
} from '@zappyo/validation';
import { z } from 'zod';

import type { ApiClient } from './api-client';
import { isApiError } from './api-error';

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

/** The admin paused the upload. Abort the signal with it: the session stays open to resume. */
export class UploadPausedError extends Error {
  constructor() {
    super('The upload is paused.');
    this.name = 'UploadPausedError';
  }
}

/**
 * The connection dropped and every retry went unanswered. The session stays open: resume it with its id
 * once the connection is back.
 */
export class ConnectionLostError extends UploadFailedError {
  readonly uploadSessionId: string;

  constructor(uploadSessionId: string, options?: { cause?: unknown }) {
    super('The connection dropped.', options);
    this.name = 'ConnectionLostError';
    this.uploadSessionId = uploadSessionId;
  }
}

/** Sends one part (or one file of a folder) to its signed URL and returns the `ETag`. */
export type PartSender = (part: {
  url: string;
  body: Blob;
  signal: AbortSignal;
  /** Bytes of this part sent so far. */
  onProgress: (sentBytes: number) => void;
  /** The `Content-Type` the URL was signed for; none for multipart parts. */
  contentType?: string | undefined;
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
  /** Called once the session is open (or read again to resume), with its id for pause and cancel. */
  onSessionOpened?: (session: UploadSession) => void;
  /**
   * Keep the session open on a pause or a lost connection, for `resumeFile`. Without it (an image),
   * every stop deletes the session and a lost connection is a plain failure.
   */
  resumable?: boolean;
};

export type ResumeFileOptions = Omit<UploadFileOptions, 'session'> & { uploadSessionId: string };

export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [1_000, 3_000, 9_000];

const FAILED_MESSAGE = 'The file could not be sent. Check your connection and try again.';
const NO_ETAG_MESSAGE =
  'Storage did not confirm the upload. Its CORS rule must expose the ETag header (AD-0005).';
const NOT_RESUMABLE_MESSAGE = 'This upload can no longer be resumed. Start it again.';

/** Network trouble or a server error can pass; a refused request (4xx) will be refused again. */
export function isWorthRetrying(error: PartUploadError): boolean {
  return (
    error.status === null || error.status === 408 || error.status === 429 || error.status >= 500
  );
}

/** Why the upload stopped: the abort reason, or a plain `AbortError`. */
export function abortError(signal: AbortSignal): Error {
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

/**
 * Whether a stop leaves the session open to resume: a pause, or a connection that dropped. Any other
 * failure, and a cancel, deletes it.
 */
export function keepsSession(error: unknown, signal: AbortSignal): boolean {
  return signal.reason instanceof UploadPausedError || error instanceof ConnectionLostError;
}

/** A call to the API that got no answer is a lost connection too: the session may still be resumed. */
export function asConnectionLost(error: unknown, uploadSessionId: string): unknown {
  return isApiError(error, 'NETWORK_ERROR')
    ? new ConnectionLostError(uploadSessionId, { cause: error })
    : error;
}

/** Uploads `file` and completes its session. Resolves with what the API created (a build or a media asset). */
export async function uploadFile(options: UploadFileOptions): Promise<CompletedUpload> {
  const { api, session: body, signal, onSessionOpened } = options;
  const session = await api.send('POST', '/upload-sessions', UploadSessionSchema, {
    body,
    ...(signal === undefined ? {} : { signal }),
  });
  onSessionOpened?.(session);
  return finishUpload(options, session, new Map());
}

/**
 * Carries on with an open session after a pause or a lost connection: the parts storage already holds
 * are kept, the others are sent, then the session is completed.
 */
export async function resumeFile(options: ResumeFileOptions): Promise<CompletedUpload> {
  const { api, uploadSessionId, signal, onSessionOpened } = options;
  const session = await api
    .get(`/upload-sessions/${uploadSessionId}`, UploadSessionDetailSchema, {
      ...(signal === undefined ? {} : { signal }),
    })
    .catch((error: unknown) => {
      throw asConnectionLost(error, uploadSessionId);
    });
  if (session.status !== 'OPEN') {
    throw new UploadFailedError(NOT_RESUMABLE_MESSAGE);
  }
  onSessionOpened?.(session);
  const arrived = new Map(session.uploadedParts.map((part) => [part.partNumber, part.etag]));
  return finishUpload(options, session, arrived);
}

/** Sends the parts not in `arrived`, then completes the session, or deletes it when the upload stops. */
async function finishUpload(
  {
    api,
    file,
    signal = new AbortController().signal,
    onProgress,
    sendPart = sendPartWithXhr,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
    wait = waitFor,
    resumable = false,
  }: Omit<UploadFileOptions, 'session'>,
  session: UploadSession,
  arrived: ReadonlyMap<number, string>,
): Promise<CompletedUpload> {
  try {
    const etags = await sendParts();
    signal.throwIfAborted();
    const parts = [...etags.entries()]
      .sort(([first], [second]) => first - second)
      .map(([partNumber, etag]) => ({ partNumber, etag }));
    return await api
      .send('POST', `/upload-sessions/${session.id}/complete`, CompletedUploadSchema, {
        body: { parts },
        signal,
      })
      .catch((error: unknown) => {
        throw asConnectionLost(error, session.id);
      });
  } catch (error) {
    if (resumable && keepsSession(error, signal)) {
      throw error;
    }
    // Best effort: an open session would otherwise keep its parts until it expires.
    await api.sendWithoutData('DELETE', `/upload-sessions/${session.id}`).catch(() => undefined);
    throw error instanceof ConnectionLostError
      ? new UploadFailedError(FAILED_MESSAGE, { cause: error })
      : error;
  }

  async function sign(partNumbers: number[]): Promise<Map<number, string>> {
    const urls = await api
      .send('POST', `/upload-sessions/${session.id}/parts`, z.array(SignedUploadUrlSchema), {
        body: { partNumbers },
        signal,
      })
      .catch((error: unknown) => {
        throw asConnectionLost(error, session.id);
      });
    return new Map(urls.map((url) => [url.partNumber ?? 0, url.url]));
  }

  async function sendParts(): Promise<Map<number, string>> {
    const { partSizeBytes, partCount } = session;
    if (partSizeBytes === null || partCount === null) {
      throw new UploadFailedError('This upload is not sent in parts.');
    }
    const sentByPart = new Map<number, number>();
    const report = (partNumber: number, sentBytes: number): void => {
      sentByPart.set(partNumber, sentBytes);
      const sentBytesInAll = [...sentByPart.values()].reduce((sum, each) => sum + each, 0);
      onProgress?.({ sentBytes: sentBytesInAll, totalBytes: file.size });
    };

    const etags = new Map<number, string>();
    const partNumbers = Array.from({ length: partCount }, (_, index) => index + 1);
    for (const partNumber of partNumbers) {
      const etag = arrived.get(partNumber);
      if (etag !== undefined) {
        etags.set(partNumber, etag);
        sentByPart.set(partNumber, partOf(file, partSizeBytes, partNumber).size);
      }
    }
    report(partNumbers.find((partNumber) => !etags.has(partNumber)) ?? 1, 0);

    const missing = partNumbers.filter((partNumber) => !etags.has(partNumber));
    for (let start = 0; start < missing.length; start += MAX_SIGNED_URLS_PER_REQUEST) {
      const batch = missing.slice(start, start + MAX_SIGNED_URLS_PER_REQUEST);
      const urls = await sign(batch);
      for (const partNumber of batch) {
        const body = partOf(file, partSizeBytes, partNumber);
        etags.set(partNumber, await sendOnePart(partNumber, body, urls));
      }
    }
    return etags;

    async function sendOnePart(
      partNumber: number,
      body: Blob,
      urls: Map<number, string>,
    ): Promise<string> {
      return sendWithRetries({
        url: urls.get(partNumber),
        send: (url) =>
          sendPart({
            url,
            body,
            signal,
            onProgress: (sentBytes) => {
              report(partNumber, sentBytes);
            },
          }),
        resign: async () => (await sign([partNumber])).get(partNumber),
        onFailedTry: () => {
          report(partNumber, 0);
        },
        uploadSessionId: session.id,
        signal,
        retryDelaysMs,
        wait,
      });
    }
  }
}

/**
 * Sends one part or file, trying again after network trouble or a server error, and signing its URL
 * again once when storage refuses it as expired (403). Every try failing without an answer is a lost
 * connection (`ConnectionLostError`); any other failure is `UploadFailedError`.
 */
export async function sendWithRetries({
  url: firstUrl,
  send,
  resign,
  onFailedTry,
  uploadSessionId,
  signal,
  retryDelaysMs,
  wait,
}: {
  url: string | undefined;
  send: (url: string) => Promise<string>;
  resign: () => Promise<string | undefined>;
  onFailedTry: () => void;
  uploadSessionId: string;
  signal: AbortSignal;
  retryDelaysMs: readonly number[];
  wait: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}): Promise<string> {
  let url = firstUrl;
  let signedAgain = false;
  let tries = 0;
  for (;;) {
    if (url === undefined) {
      throw new UploadFailedError(FAILED_MESSAGE);
    }
    try {
      return await send(url);
    } catch (error) {
      onFailedTry();
      if (signal.aborted || !(error instanceof PartUploadError)) {
        throw error;
      }
      // A signed URL lives a short while; one that ran out is refused with 403.
      if (error.status === 403 && !signedAgain) {
        signedAgain = true;
        url = await resign();
        continue;
      }
      const delay = retryDelaysMs[tries];
      if (delay === undefined && error.status === null) {
        throw new ConnectionLostError(uploadSessionId, { cause: error });
      }
      if (!isWorthRetrying(error) || delay === undefined) {
        throw new UploadFailedError(FAILED_MESSAGE, { cause: error });
      }
      tries += 1;
      await wait(delay, signal);
    }
  }
}

/** Sends a part with `XMLHttpRequest`, which, unlike `fetch`, reports upload progress. */
export const sendPartWithXhr: PartSender = ({ url, body, signal, onProgress, contentType }) =>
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
    if (contentType !== undefined) {
      request.setRequestHeader('Content-Type', contentType);
    }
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
