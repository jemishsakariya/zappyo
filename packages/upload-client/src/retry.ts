/*
 * Sending one part (or one file of a folder) with retries: network trouble and server errors are tried
 * again after a pause, an expired signed URL is signed again once, anything else stops the upload.
 */
import {
  abortError,
  ConnectionLostError,
  PartUploadError,
  UPLOAD_FAILED_MESSAGE,
  UploadFailedError,
} from './errors.js';

/** The pauses before each new try of a failed part; one try per entry. */
export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [1_000, 3_000, 9_000];

/** Waits `milliseconds`; ends early with the abort reason. Tests pass one that does not wait. */
export type Wait = (milliseconds: number, signal: AbortSignal) => Promise<void>;

/** Network trouble or a server error can pass; a refused request (4xx) will be refused again. */
export function isWorthRetrying(error: PartUploadError): boolean {
  return (
    error.status === null || error.status === 408 || error.status === 429 || error.status >= 500
  );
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

/** What `sendWithRetries` needs for one part or file. */
export type SendWithRetriesOptions = {
  /** The signed URL; `undefined` when the API did not sign this part. */
  url: string | undefined;
  /** Sends to the URL and resolves with the `ETag`. */
  send: (url: string) => Promise<string>;
  /** Signs this part's URL again. */
  resign: () => Promise<string | undefined>;
  /** Called after every failed try, to take the part's bytes out of the progress. */
  onFailedTry: () => void;
  uploadSessionId: string;
  signal: AbortSignal;
  retryDelaysMs: readonly number[];
  wait: Wait;
};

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
}: SendWithRetriesOptions): Promise<string> {
  let url = firstUrl;
  let signedAgain = false;
  let tries = 0;
  for (;;) {
    if (url === undefined) {
      throw new UploadFailedError(UPLOAD_FAILED_MESSAGE);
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
        throw new UploadFailedError(UPLOAD_FAILED_MESSAGE, { cause: error });
      }
      tries += 1;
      await wait(delay, signal);
    }
  }
}
