/*
 * Sends one file straight from the browser to storage through an upload session (decision AD-0005; our
 * own client instead of Uppy, decisions AD-0009 and 0028 section 8). The API opens the session and
 * chooses the part size, signs each part's URL, and completes the upload only after checking every part
 * and the size. The file's bytes never pass through the API or the app's server.
 *
 * This file knows no API: each app passes its own calls (`UploadSessionApi`), so the admin panel and the
 * website's submission form share the slicing, the parallel parts, the progress, the retries, pause,
 * resume and cancel.
 *
 * A part that fails on the network or with a server error is sent again after a pause; a part whose
 * signed URL has expired is signed again. When the upload fails or is cancelled, the session is deleted
 * so its parts do not wait in quarantine until they expire. With `resumable`, two stops keep the session
 * open instead, so `resumeFile` can carry on from the parts it holds: a pause (the signal aborted with
 * `UploadPausedError`) and a lost connection (`ConnectionLostError`).
 */
import {
  asConnectionLost,
  ConnectionLostError,
  keepsSession,
  NOT_RESUMABLE_MESSAGE,
  UPLOAD_FAILED_MESSAGE,
  UploadFailedError,
} from './errors.js';
import { DEFAULT_RETRY_DELAYS_MS, sendWithRetries, waitFor, type Wait } from './retry.js';
import { sendPartWithXhr, type PartSender } from './xhr-part-sender.js';

/** How far the upload is, across every part. */
export type UploadProgress = { sentBytes: number; totalBytes: number };

/** An open upload session as the API answers it: the part size and count are the API's choice. */
export type OpenedUploadSession = {
  id: string;
  /** `null` for a session that is not sent in parts (a folder). */
  partSizeBytes: number | null;
  partCount: number | null;
};

/** A part storage holds, with the `ETag` it answered. */
export type UploadedPart = { partNumber: number; etag: string };

/** A session read again to resume it: whether it is still open and the parts storage already holds. */
export type UploadSessionToResume = OpenedUploadSession & {
  isOpen: boolean;
  uploadedParts: readonly UploadedPart[];
};

/** One signed part URL. */
export type SignedPart = { partNumber: number; url: string };

/** The API calls every upload needs. Each app builds these from its own API client. */
export type UploadSessionApi<TCompleted> = {
  /** Signs the URLs of these parts. */
  signParts: (
    uploadSessionId: string,
    partNumbers: readonly number[],
    signal: AbortSignal,
  ) => Promise<readonly SignedPart[]>;
  /** Completes the session with every part's `ETag`, in part order; resolves with what the API made. */
  completeSession: (
    uploadSessionId: string,
    parts: readonly UploadedPart[],
    signal: AbortSignal,
  ) => Promise<TCompleted>;
  /** Deletes the session and its parts. Called best effort: its failure is ignored. */
  abortSession: (uploadSessionId: string) => Promise<void>;
  /** The most part URLs one `signParts` call may ask for (the API's limit). */
  maxPartsPerSigning: number;
  /** Whether an API call failed without an answer, so the session may still be resumed. */
  isConnectionError?: (error: unknown) => boolean;
};

/** Opens the session for this file. */
export type OpenSession = (signal: AbortSignal | undefined) => Promise<OpenedUploadSession>;

/** Reads an open session and the parts it holds, to resume it. */
export type ReadSession = (
  uploadSessionId: string,
  signal: AbortSignal | undefined,
) => Promise<UploadSessionToResume>;

/** What every upload and resume takes besides its API calls. */
export type PartUploadOptions = {
  file: Blob;
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
  /** Called once the session is open (or read again to resume), with its id for pause and cancel. */
  onSessionOpened?: (session: OpenedUploadSession) => void;
  /** Defaults to `sendPartWithXhr`; tests pass their own. */
  sendPart?: PartSender;
  /** The pauses before each new try of a failed part; one try per entry. */
  retryDelaysMs?: readonly number[];
  /** Defaults to `waitFor`; tests pass one that does not wait. */
  wait?: Wait;
  /**
   * Keep the session open on a pause or a lost connection, for `resumeFile`. Without it (an image),
   * every stop deletes the session and a lost connection is a plain failure.
   */
  resumable?: boolean;
  /** How many parts are sent at once. The default, 1, sends them one after another. */
  concurrentParts?: number;
};

export type UploadFileOptions<TCompleted> = PartUploadOptions & {
  api: UploadSessionApi<TCompleted> & { openSession: OpenSession };
};

export type ResumeFileOptions<TCompleted> = PartUploadOptions & {
  api: UploadSessionApi<TCompleted> & { readSession: ReadSession };
  uploadSessionId: string;
};

const NOT_IN_PARTS_MESSAGE = 'This upload is not sent in parts.';

/** The part with `partNumber` (counted from 1) of a file cut into parts of `partSize` bytes. */
export function partOf(file: Blob, partSize: number, partNumber: number): Blob {
  const start = (partNumber - 1) * partSize;
  return file.slice(start, Math.min(start + partSize, file.size));
}

/** Opens a session, sends every part and completes it. Resolves with what the API made. */
export async function uploadFile<TCompleted>(
  options: UploadFileOptions<TCompleted>,
): Promise<TCompleted> {
  const { api, signal, onSessionOpened } = options;
  const session = await api.openSession(signal);
  onSessionOpened?.(session);
  return finishUpload(options, session, new Map());
}

/**
 * Carries on with an open session after a pause or a lost connection: the parts storage already holds
 * are kept, the others are sent, then the session is completed.
 */
export async function resumeFile<TCompleted>(
  options: ResumeFileOptions<TCompleted>,
): Promise<TCompleted> {
  const { api, uploadSessionId, signal, onSessionOpened } = options;
  const session = await api.readSession(uploadSessionId, signal).catch((error: unknown) => {
    throw connectionLostOr(api, error, uploadSessionId);
  });
  if (!session.isOpen) {
    throw new UploadFailedError(NOT_RESUMABLE_MESSAGE);
  }
  onSessionOpened?.(session);
  const arrived = new Map(session.uploadedParts.map((part) => [part.partNumber, part.etag]));
  return finishUpload(options, session, arrived);
}

function connectionLostOr<TCompleted>(
  api: UploadSessionApi<TCompleted>,
  error: unknown,
  uploadSessionId: string,
): unknown {
  return asConnectionLost(error, uploadSessionId, api.isConnectionError ?? (() => false));
}

/** Sends the parts not in `arrived`, then completes the session, or deletes it when the upload stops. */
async function finishUpload<TCompleted>(
  options: PartUploadOptions & { api: UploadSessionApi<TCompleted> },
  session: OpenedUploadSession,
  arrived: ReadonlyMap<number, string>,
): Promise<TCompleted> {
  const { api, signal = new AbortController().signal, resumable = false } = options;
  try {
    const etags = await sendMissingParts(options, session, arrived, signal);
    signal.throwIfAborted();
    const parts = [...etags.entries()]
      .sort(([first], [second]) => first - second)
      .map(([partNumber, etag]) => ({ partNumber, etag }));
    return await api.completeSession(session.id, parts, signal).catch((error: unknown) => {
      throw connectionLostOr(api, error, session.id);
    });
  } catch (error) {
    if (resumable && keepsSession(error, signal)) {
      throw error;
    }
    // Best effort: an open session would otherwise keep its parts until it expires.
    await api.abortSession(session.id).catch(() => undefined);
    throw error instanceof ConnectionLostError
      ? new UploadFailedError(UPLOAD_FAILED_MESSAGE, { cause: error })
      : error;
  }
}

/** Signs and sends every part storage does not hold yet; resolves with every part's `ETag`. */
async function sendMissingParts<TCompleted>(
  {
    api,
    file,
    onProgress,
    sendPart = sendPartWithXhr,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
    wait = waitFor,
    concurrentParts = 1,
  }: PartUploadOptions & { api: UploadSessionApi<TCompleted> },
  session: OpenedUploadSession,
  arrived: ReadonlyMap<number, string>,
  signal: AbortSignal,
): Promise<Map<number, string>> {
  const { partSizeBytes, partCount } = session;
  if (partSizeBytes === null || partCount === null) {
    throw new UploadFailedError(NOT_IN_PARTS_MESSAGE);
  }
  const progress = progressReporter(file.size, onProgress);
  const etags = new Map<number, string>();
  const partNumbers = Array.from({ length: partCount }, (_, index) => index + 1);
  for (const partNumber of partNumbers) {
    const etag = arrived.get(partNumber);
    if (etag !== undefined) {
      etags.set(partNumber, etag);
      progress.set(partNumber, partOf(file, partSizeBytes, partNumber).size);
    }
  }
  const missing = partNumbers.filter((partNumber) => !etags.has(partNumber));
  progress.report(missing[0] ?? 1, 0);

  const sign = async (numbers: readonly number[], partSignal: AbortSignal) => {
    const signed = await api.signParts(session.id, numbers, partSignal).catch((error: unknown) => {
      throw connectionLostOr(api, error, session.id);
    });
    return new Map(signed.map((part) => [part.partNumber, part.url]));
  };

  await withStoppableParts(signal, async (partSignal, stopParts) => {
    for (let start = 0; start < missing.length; start += api.maxPartsPerSigning) {
      const batch = missing.slice(start, start + api.maxPartsPerSigning);
      const urls = await sign(batch, partSignal);
      await runAtMost(concurrentParts, batch, stopParts, async (partNumber) => {
        const body = partOf(file, partSizeBytes, partNumber);
        const etag = await sendWithRetries({
          url: urls.get(partNumber),
          send: (url) =>
            sendPart({
              url,
              body,
              signal: partSignal,
              onProgress: (sentBytes) => {
                progress.report(partNumber, sentBytes);
              },
            }),
          resign: async () => (await sign([partNumber], partSignal)).get(partNumber),
          onFailedTry: () => {
            progress.report(partNumber, 0);
          },
          uploadSessionId: session.id,
          signal: partSignal,
          retryDelaysMs,
          wait,
        });
        etags.set(partNumber, etag);
      });
    }
  });
  return etags;
}

/** Adds up the bytes sent of each part and reports the total. */
function progressReporter(
  totalBytes: number,
  onProgress: ((progress: UploadProgress) => void) | undefined,
): {
  set: (partNumber: number, sentBytes: number) => void;
  report: (partNumber: number, sentBytes: number) => void;
} {
  const sentByPart = new Map<number, number>();
  return {
    set: (partNumber, sentBytes) => {
      sentByPart.set(partNumber, sentBytes);
    },
    report: (partNumber, sentBytes) => {
      sentByPart.set(partNumber, sentBytes);
      const sentBytesInAll = [...sentByPart.values()].reduce((sum, each) => sum + each, 0);
      onProgress?.({ sentBytes: sentBytesInAll, totalBytes });
    },
  };
}

/**
 * Runs `work` with a signal of its own for the parts: it aborts when the upload's signal aborts (with the
 * same reason, so a pause stays a pause), and `stopParts` aborts it when one part fails, so the parts
 * still in flight stop too.
 */
async function withStoppableParts(
  signal: AbortSignal,
  work: (partSignal: AbortSignal, stopParts: (reason: unknown) => void) => Promise<void>,
): Promise<void> {
  const parts = new AbortController();
  const follow = (): void => {
    parts.abort(signal.reason);
  };
  if (signal.aborted) {
    follow();
  }
  signal.addEventListener('abort', follow, { once: true });
  try {
    await work(parts.signal, (reason) => {
      if (!parts.signal.aborted) {
        parts.abort(reason);
      }
    });
  } finally {
    signal.removeEventListener('abort', follow);
  }
}

/**
 * Runs `task` for every item, at most `limit` at once, in order. The first failure stops the others
 * (through `stopOthers`) and is the one thrown.
 */
async function runAtMost<T>(
  limit: number,
  items: readonly T[],
  stopOthers: (reason: unknown) => void,
  task: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const failures: unknown[] = [];
  const worker = async (): Promise<void> => {
    while (failures.length === 0 && next < items.length) {
      const item = items[next];
      next += 1;
      if (item === undefined) {
        return;
      }
      try {
        await task(item);
      } catch (error) {
        failures.push(error);
        stopOthers(error);
      }
    }
  };
  const workers = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workers }, worker));
  if (failures.length > 0) {
    throw failures[0];
  }
}
