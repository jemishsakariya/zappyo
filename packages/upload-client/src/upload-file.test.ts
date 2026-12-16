import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ConnectionLostError,
  PartUploadError,
  UPLOAD_FAILED_MESSAGE,
  UploadFailedError,
  UploadPausedError,
} from './errors.js';
import {
  partOf,
  resumeFile,
  uploadFile,
  type OpenSession,
  type ReadSession,
  type UploadedPart,
  type UploadProgress,
  type UploadSessionApi,
  type UploadSessionToResume,
} from './upload-file.js';
import type { PartSender } from './xhr-part-sender.js';

const SESSION_ID = 'session-1';

class OfflineError extends Error {}

type Call =
  | { call: 'open' }
  | { call: 'read'; uploadSessionId: string }
  | { call: 'sign'; partNumbers: readonly number[] }
  | { call: 'complete'; parts: readonly UploadedPart[] }
  | { call: 'abort'; uploadSessionId: string };

/**
 * A fake of the app's API calls: the session has `partSizeBytes` parts of a `fileSize` file, signs
 * `https://storage.test/{n}?signed={count}`, and completes with `'completed'`.
 */
function fakeApi(
  partSizeBytes: number,
  fileSize: number,
  extra: { resume?: Partial<UploadSessionToResume>; offlineSigning?: boolean } = {},
) {
  const calls: Call[] = [];
  let signCount = 0;
  const session = {
    id: SESSION_ID,
    partSizeBytes,
    partCount: Math.ceil(fileSize / partSizeBytes),
  };
  const api = {
    maxPartsPerSigning: 100,
    isConnectionError: (error: unknown) => error instanceof OfflineError,
    openSession: () => {
      calls.push({ call: 'open' });
      return Promise.resolve(session);
    },
    readSession: (uploadSessionId: string) => {
      calls.push({ call: 'read', uploadSessionId });
      return Promise.resolve({ ...session, isOpen: true, uploadedParts: [], ...extra.resume });
    },
    signParts: (_id: string, partNumbers: readonly number[]) => {
      calls.push({ call: 'sign', partNumbers });
      if (extra.offlineSigning === true) {
        return Promise.reject(new OfflineError('offline'));
      }
      signCount += 1;
      return Promise.resolve(
        partNumbers.map((partNumber) => ({
          partNumber,
          url: `https://storage.test/${String(partNumber)}?signed=${String(signCount)}`,
        })),
      );
    },
    completeSession: (_id: string, parts: readonly UploadedPart[]) => {
      calls.push({ call: 'complete', parts });
      return Promise.resolve('completed');
    },
    abortSession: (uploadSessionId: string) => {
      calls.push({ call: 'abort', uploadSessionId });
      return Promise.resolve();
    },
  } satisfies UploadSessionApi<string> & { openSession: OpenSession; readSession: ReadSession };
  return { api, calls };
}

/** A part sender that stores each part's text and answers `"etag-{n}"`; `answers` replace tries in order. */
function recordingSender(
  answers: (((partNumber: number) => Promise<string> | undefined) | undefined)[] = [],
) {
  const sent: { url: string; text: string }[] = [];
  const sendPart: PartSender = async ({ url, body, onProgress }) => {
    const partNumber = Number(new URL(url).pathname.slice(1));
    const answer = answers.shift()?.(partNumber);
    if (answer !== undefined) {
      return answer;
    }
    sent.push({ url, text: await body.text() });
    onProgress(body.size);
    return `"etag-${String(partNumber)}"`;
  };
  return { sent, sendPart };
}

const noWait = vi.fn((_milliseconds: number, _signal: AbortSignal) => Promise.resolve());
const offline = () => Promise.reject(new PartUploadError(null));

afterEach(() => {
  noWait.mockClear();
});

describe('partOf', () => {
  it('cuts a file into parts of the given size, counted from 1', async () => {
    const file = new Blob(['abcdefg']);
    expect(await partOf(file, 3, 1).text()).toBe('abc');
    expect(await partOf(file, 3, 2).text()).toBe('def');
  });

  it('cuts the last part short', async () => {
    expect(await partOf(new Blob(['abcdefg']), 3, 3).text()).toBe('g');
  });
});

describe('uploadFile', () => {
  it('slices the file, sends each part to its URL and completes with the ETags in order', async () => {
    const { api, calls } = fakeApi(4, 10);
    const { sent, sendPart } = recordingSender();
    const opened = vi.fn();
    const result = await uploadFile({
      api,
      file: new Blob(['0123456789']),
      sendPart,
      onSessionOpened: opened,
    });

    expect(result).toBe('completed');
    expect(opened).toHaveBeenCalledWith(expect.objectContaining({ id: SESSION_ID }));
    expect(calls.slice(0, 2)).toEqual([{ call: 'open' }, { call: 'sign', partNumbers: [1, 2, 3] }]);
    expect(sent.map((part) => part.text)).toEqual(['0123', '4567', '89']);
    expect(calls.at(-1)).toEqual({
      call: 'complete',
      parts: [
        { partNumber: 1, etag: '"etag-1"' },
        { partNumber: 2, etag: '"etag-2"' },
        { partNumber: 3, etag: '"etag-3"' },
      ],
    });
  });

  it('reports progress as bytes sent out of the whole file', async () => {
    const { api } = fakeApi(4, 10);
    const progress: UploadProgress[] = [];
    await uploadFile({
      api,
      file: new Blob(['0123456789']),
      sendPart: recordingSender().sendPart,
      onProgress: (each) => progress.push(each),
    });
    expect(progress.map((each) => each.sentBytes)).toEqual([0, 4, 8, 10]);
    expect(progress.every((each) => each.totalBytes === 10)).toBe(true);
  });

  it('signs no more parts at a time than the API allows', async () => {
    const { api, calls } = fakeApi(1, 150);
    const { sent, sendPart } = recordingSender();
    await uploadFile({ api, file: new Blob(['x'.repeat(150)]), sendPart });
    const signed = calls.flatMap((each) => (each.call === 'sign' ? [each.partNumbers.length] : []));
    expect(signed).toEqual([100, 50]);
    expect(sent).toHaveLength(150);
  });

  it('sends a failed part again after a pause and takes its bytes out of the progress', async () => {
    const { api } = fakeApi(4, 8);
    const { sent, sendPart } = recordingSender([
      offline,
      () => Promise.reject(new PartUploadError(503)),
    ]);
    const progress: UploadProgress[] = [];
    await uploadFile({
      api,
      file: new Blob(['01234567']),
      sendPart,
      wait: noWait,
      retryDelaysMs: [10, 20, 30],
      onProgress: (each) => progress.push(each),
    });
    expect(noWait.mock.calls.map(([delay]) => delay)).toEqual([10, 20]);
    expect(sent.map((part) => part.text)).toEqual(['0123', '4567']);
    expect(progress.at(-1)).toEqual({ sentBytes: 8, totalBytes: 8 });
  });

  it('gives up once the tries run out, and aborts the session', async () => {
    const { api, calls } = fakeApi(4, 8);
    const failing = () => Promise.reject(new PartUploadError(500));
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        sendPart: recordingSender([failing, failing, failing]).sendPart,
        wait: noWait,
        retryDelaysMs: [1, 1],
      }),
    ).rejects.toThrow(new UploadFailedError(UPLOAD_FAILED_MESSAGE));
    expect(calls.at(-1)).toEqual({ call: 'abort', uploadSessionId: SESSION_ID });
    expect(calls.some((each) => each.call === 'complete')).toBe(false);
  });

  it('does not send again a part storage refused', async () => {
    const { api } = fakeApi(4, 8);
    const { sendPart } = recordingSender([() => Promise.reject(new PartUploadError(400))]);
    await expect(
      uploadFile({ api, file: new Blob(['01234567']), sendPart, wait: noWait }),
    ).rejects.toBeInstanceOf(UploadFailedError);
    expect(noWait).not.toHaveBeenCalled();
  });

  it('signs a part again once when its URL has expired', async () => {
    const { api, calls } = fakeApi(4, 4);
    const { sent, sendPart } = recordingSender([() => Promise.reject(new PartUploadError(403))]);
    await uploadFile({ api, file: new Blob(['0123']), sendPart, wait: noWait });
    expect(calls.filter((each) => each.call === 'sign')).toHaveLength(2);
    expect(sent.map((part) => part.url)).toEqual(['https://storage.test/1?signed=2']);
  });

  it('calls abort when cancelled, without completing', async () => {
    const { api, calls } = fakeApi(4, 8);
    const controller = new AbortController();
    const { sendPart } = recordingSender([
      () => {
        controller.abort();
        return Promise.reject(new DOMException('Stopped', 'AbortError'));
      },
    ]);
    await expect(
      uploadFile({ api, file: new Blob(['01234567']), sendPart, signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.some((each) => each.call === 'complete')).toBe(false);
    expect(calls.at(-1)).toEqual({ call: 'abort', uploadSessionId: SESSION_ID });
  });

  it('a cancel aborts a resumable session too', async () => {
    const { api, calls } = fakeApi(4, 8);
    const controller = new AbortController();
    controller.abort();
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        sendPart: recordingSender().sendPart,
        signal: controller.signal,
        resumable: true,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.at(-1)).toEqual({ call: 'abort', uploadSessionId: SESSION_ID });
  });
});

describe('parallel parts', () => {
  /** A sender whose parts wait until `release` is called, to see how many are in flight at once. */
  function heldSender() {
    let inFlight = 0;
    let mostInFlight = 0;
    const waiting: (() => void)[] = [];
    const sendPart: PartSender = async ({ url, body, onProgress }) => {
      inFlight += 1;
      mostInFlight = Math.max(mostInFlight, inFlight);
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
      });
      inFlight -= 1;
      onProgress(body.size);
      return `"etag-${new URL(url).pathname.slice(1)}"`;
    };
    const releaseAll = async (): Promise<void> => {
      while (waiting.length > 0) {
        waiting.shift()?.();
        await Promise.resolve();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    };
    return { sendPart, releaseAll, mostInFlight: () => mostInFlight };
  }

  it('sends up to `concurrentParts` parts at once and still completes in part order', async () => {
    const { api, calls } = fakeApi(2, 10);
    const sender = heldSender();
    const progress: UploadProgress[] = [];
    const uploading = uploadFile({
      api,
      file: new Blob(['0123456789']),
      sendPart: sender.sendPart,
      concurrentParts: 3,
      onProgress: (each) => progress.push(each),
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await sender.releaseAll();
    await expect(uploading).resolves.toBe('completed');
    expect(sender.mostInFlight()).toBe(3);
    expect(calls.at(-1)).toEqual({
      call: 'complete',
      parts: [1, 2, 3, 4, 5].map((partNumber) => ({
        partNumber,
        etag: `"etag-${String(partNumber)}"`,
      })),
    });
    expect(progress.at(-1)).toEqual({ sentBytes: 10, totalBytes: 10 });
  });

  it('one part failing stops the parts in flight and aborts the session', async () => {
    const { api, calls } = fakeApi(2, 6);
    const stopped: string[] = [];
    const sendPart: PartSender = ({ url, signal }) => {
      if (url.includes('/1?')) {
        return Promise.reject(new PartUploadError(400));
      }
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          stopped.push(url);
          reject(new DOMException('Stopped', 'AbortError'));
        });
      });
    };
    await expect(
      uploadFile({ api, file: new Blob(['012345']), sendPart, concurrentParts: 3, wait: noWait }),
    ).rejects.toBeInstanceOf(UploadFailedError);
    expect(stopped).toHaveLength(2);
    expect(calls.at(-1)).toEqual({ call: 'abort', uploadSessionId: SESSION_ID });
  });
});

describe('pause, a lost connection and resume', () => {
  it('keeps the session open when paused', async () => {
    const { api, calls } = fakeApi(4, 8);
    const controller = new AbortController();
    const { sendPart } = recordingSender([
      undefined,
      () => {
        controller.abort(new UploadPausedError());
        return Promise.reject(new DOMException('Stopped', 'AbortError'));
      },
    ]);
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        sendPart,
        signal: controller.signal,
        resumable: true,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.some((each) => each.call === 'abort' || each.call === 'complete')).toBe(false);
  });

  it('keeps the session open when the connection drops, and names the session', async () => {
    const { api, calls } = fakeApi(4, 8);
    const failure: unknown = await uploadFile({
      api,
      file: new Blob(['01234567']),
      sendPart: recordingSender([offline, offline]).sendPart,
      wait: noWait,
      retryDelaysMs: [1],
      resumable: true,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ConnectionLostError);
    expect(failure).toMatchObject({ uploadSessionId: SESSION_ID });
    expect(calls.some((each) => each.call === 'abort')).toBe(false);
  });

  it('treats an API call the app says got no answer as a lost connection', async () => {
    const { api, calls } = fakeApi(4, 8, { offlineSigning: true });
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        sendPart: recordingSender().sendPart,
        resumable: true,
      }),
    ).rejects.toBeInstanceOf(ConnectionLostError);
    expect(calls.some((each) => each.call === 'abort')).toBe(false);
  });

  it('without `resumable`, a lost connection aborts the session and fails plainly', async () => {
    const { api, calls } = fakeApi(4, 8);
    const failure: unknown = await uploadFile({
      api,
      file: new Blob(['01234567']),
      sendPart: recordingSender([offline]).sendPart,
      wait: noWait,
      retryDelaysMs: [],
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(UploadFailedError);
    expect(failure).not.toBeInstanceOf(ConnectionLostError);
    expect(calls.at(-1)).toEqual({ call: 'abort', uploadSessionId: SESSION_ID });
  });

  it('resumes with only the parts storage does not hold yet', async () => {
    const { api, calls } = fakeApi(4, 10, {
      resume: { uploadedParts: [{ partNumber: 2, etag: '"held-2"' }] },
    });
    const { sent, sendPart } = recordingSender();
    const progress: UploadProgress[] = [];
    const result = await resumeFile({
      api,
      uploadSessionId: SESSION_ID,
      file: new Blob(['0123456789']),
      sendPart,
      resumable: true,
      onProgress: (each) => progress.push(each),
    });
    expect(result).toBe('completed');
    expect(calls.slice(0, 2)).toEqual([
      { call: 'read', uploadSessionId: SESSION_ID },
      { call: 'sign', partNumbers: [1, 3] },
    ]);
    expect(sent.map((part) => part.text)).toEqual(['0123', '89']);
    expect(calls.at(-1)).toEqual({
      call: 'complete',
      parts: [
        { partNumber: 1, etag: '"etag-1"' },
        { partNumber: 2, etag: '"held-2"' },
        { partNumber: 3, etag: '"etag-3"' },
      ],
    });
    expect(progress[0]).toEqual({ sentBytes: 4, totalBytes: 10 });
    expect(progress.at(-1)).toEqual({ sentBytes: 10, totalBytes: 10 });
  });

  it('pauses, then resumes the same session to the end', async () => {
    const { api, calls } = fakeApi(4, 8);
    const controller = new AbortController();
    const held: UploadedPart[] = [];
    const pausing: PartSender = async ({ url, body }) => {
      if (url.includes('/2?')) {
        controller.abort(new UploadPausedError());
        throw new DOMException('Stopped', 'AbortError');
      }
      held.push({ partNumber: 1, etag: '"etag-1"' });
      await body.text();
      return '"etag-1"';
    };
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        sendPart: pausing,
        signal: controller.signal,
        resumable: true,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(controller.signal.reason).toBeInstanceOf(UploadPausedError);

    const resumed = fakeApi(4, 8, { resume: { uploadedParts: held } });
    const { sent, sendPart } = recordingSender();
    await expect(
      resumeFile({
        api: resumed.api,
        uploadSessionId: SESSION_ID,
        file: new Blob(['01234567']),
        sendPart,
        resumable: true,
      }),
    ).resolves.toBe('completed');
    expect(sent.map((part) => part.text)).toEqual(['4567']);
    expect(calls.some((each) => each.call === 'abort')).toBe(false);
  });

  it('refuses to resume a session that is no longer open', async () => {
    const { api, calls } = fakeApi(4, 8, { resume: { isOpen: false } });
    await expect(
      resumeFile({
        api,
        uploadSessionId: SESSION_ID,
        file: new Blob(['01234567']),
        sendPart: recordingSender().sendPart,
        resumable: true,
      }),
    ).rejects.toThrow(
      new UploadFailedError('This upload can no longer be resumed. Start it again.'),
    );
    expect(calls).toHaveLength(1);
  });

  it('a resume that cannot read the session is still a lost connection', async () => {
    const { api } = fakeApi(4, 4);
    await expect(
      resumeFile({
        api: { ...api, readSession: () => Promise.reject(new OfflineError('offline')) },
        uploadSessionId: SESSION_ID,
        file: new Blob(['0123']),
        sendPart: recordingSender().sendPart,
        resumable: true,
      }),
    ).rejects.toMatchObject({ name: 'ConnectionLostError', uploadSessionId: SESSION_ID });
  });
});
