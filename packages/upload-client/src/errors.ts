/*
 * The ways an upload can stop. Each app shows its own words for them; `UploadFailedError.message` is a
 * plain sentence that can be shown as it is.
 */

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

/** The upload could not finish; `message` is written for the person uploading. */
export class UploadFailedError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'UploadFailedError';
  }
}

/** The person paused the upload. Abort the signal with it: the session stays open to resume. */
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

/** The general failure message, for a part that could not be sent. */
export const UPLOAD_FAILED_MESSAGE =
  'The file could not be sent. Check your connection and try again.';

/** For a session that is no longer open when the upload tries to resume it. */
export const NOT_RESUMABLE_MESSAGE = 'This upload can no longer be resumed. Start it again.';

/** Why the upload stopped: the abort reason, or a plain `AbortError`. */
export function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The upload was cancelled.', 'AbortError');
}

/**
 * Whether a stop leaves the session open to resume: a pause, or a connection that dropped. Any other
 * failure, and a cancel, deletes it.
 */
export function keepsSession(error: unknown, signal: AbortSignal): boolean {
  return signal.reason instanceof UploadPausedError || error instanceof ConnectionLostError;
}

/**
 * A call to the API that got no answer is a lost connection too: the session may still be resumed.
 * `isConnectionError` is the app's own test of its API client's errors.
 */
export function asConnectionLost(
  error: unknown,
  uploadSessionId: string,
  isConnectionError: (error: unknown) => boolean,
): unknown {
  return isConnectionError(error)
    ? new ConnectionLostError(uploadSessionId, { cause: error })
    : error;
}
