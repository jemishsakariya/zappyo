import type { SignedUploadUrl, UploadSession, UploadSessionDetail } from '@zappyo/validation';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createApiClient } from './api-client';
import {
  ConnectionLostError,
  partOf,
  PartUploadError,
  resumeFile,
  sendPartWithXhr,
  uploadFile,
  UploadFailedError,
  UploadPausedError,
  type PartSender,
  type SingleFileSessionBody,
  type UploadProgress,
} from './upload-client';

const SESSION_ID = '0190f0f0-0000-7000-8000-000000000001';
const MEDIA_ID = '0190f0f0-0000-7000-8000-000000000002';
const BODY: SingleFileSessionBody = {
  purpose: 'MEDIA',
  kind: 'SINGLE_FILE',
  fileName: 'icon.png',
  mimeType: 'image/png',
  sizeBytes: 10,
};

type Call = { method: string; path: string; body: unknown };

const BASE = '/api/v1/admin';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/**
 * A real API client over a stub `fetch`: the API opens a session with `partSizeBytes`, signs
 * `https://storage.test/{n}`, completes, and deletes. `createAnswer` replaces the answer to opening;
 * `detail` changes what `GET …/{id}` answers; `offlineSigning` makes every signing request fail to
 * reach the API.
 */
function fakeApi(
  partSizeBytes: number,
  fileSize: number,
  createAnswer?: Response,
  extra: { detail?: Partial<UploadSessionDetail>; offlineSigning?: boolean } = {},
) {
  const calls: Call[] = [];
  let signCount = 0;
  const session: UploadSession = {
    id: SESSION_ID,
    purpose: 'MEDIA',
    kind: 'SINGLE_FILE',
    status: 'OPEN',
    gameId: null,
    fileName: 'icon.png',
    declaredSizeBytes: fileSize,
    partSizeBytes,
    partCount: Math.ceil(fileSize / partSizeBytes),
    expiresAt: '2026-12-07T10:00:00.000Z',
    completedAt: null,
    createdAt: '2026-12-06T10:00:00.000Z',
  };
  const fetchStub = vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = (input instanceof Request ? input.url : String(input)).slice(BASE.length);
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const method = init.method ?? 'GET';
    calls.push({ method, path, body });
    if (path === '/upload-sessions') {
      return Promise.resolve(createAnswer ?? json(201, { data: session }));
    }
    if (method === 'GET') {
      const detail: UploadSessionDetail = {
        ...session,
        uploadedParts: [],
        uploadedFiles: [],
        ...extra.detail,
      };
      return Promise.resolve(json(200, { data: detail }));
    }
    if (path.endsWith('/parts')) {
      if (extra.offlineSigning === true) {
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      signCount += 1;
      const { partNumbers } = PartNumbers.parse(body);
      const urls: SignedUploadUrl[] = partNumbers.map((partNumber) => ({
        partNumber,
        relativePath: null,
        url: `https://storage.test/${String(partNumber)}?signed=${String(signCount)}`,
        expiresAt: '2026-12-06T10:15:00.000Z',
      }));
      return Promise.resolve(json(200, { data: urls }));
    }
    if (method === 'DELETE') {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(
      json(202, { data: { uploadSessionId: SESSION_ID, buildId: null, mediaAssetId: MEDIA_ID } }),
    );
  });
  const api = createApiClient({ baseUrl: BASE, fetch: fetchStub });
  api.setCsrfToken('token-1');
  return { api, calls };
}

const PartNumbers = z.object({ partNumbers: z.array(z.number()) });

/** A part sender that stores each part's text and answers `etag-{n}`. */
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

afterEach(() => {
  noWait.mockClear();
  vi.unstubAllGlobals();
});

describe('uploadFile', () => {
  it('sends each part to its signed URL and completes with the ETags in order', async () => {
    const { api, calls } = fakeApi(4, 10);
    const { sent, sendPart } = recordingSender();
    const progress: UploadProgress[] = [];
    const result = await uploadFile({
      api,
      file: new Blob(['0123456789']),
      session: BODY,
      sendPart,
      onProgress: (each) => progress.push(each),
    });

    expect(result.mediaAssetId).toBe(MEDIA_ID);
    expect(calls[0]).toEqual({ method: 'POST', path: '/upload-sessions', body: BODY });
    expect(calls[1]).toEqual({
      method: 'POST',
      path: `/upload-sessions/${SESSION_ID}/parts`,
      body: { partNumbers: [1, 2, 3] },
    });
    expect(sent.map((part) => part.text)).toEqual(['0123', '4567', '89']);
    expect(calls.at(-1)).toEqual({
      method: 'POST',
      path: `/upload-sessions/${SESSION_ID}/complete`,
      body: {
        parts: [
          { partNumber: 1, etag: '"etag-1"' },
          { partNumber: 2, etag: '"etag-2"' },
          { partNumber: 3, etag: '"etag-3"' },
        ],
      },
    });
    expect(progress[0]).toEqual({ sentBytes: 0, totalBytes: 10 });
    expect(progress.at(-1)).toEqual({ sentBytes: 10, totalBytes: 10 });
  });

  it('signs at most 100 parts at a time', async () => {
    const { api, calls } = fakeApi(1, 150);
    const { sent, sendPart } = recordingSender();
    await uploadFile({ api, file: new Blob(['x'.repeat(150)]), session: BODY, sendPart });
    const signed = calls.filter((call) => call.path.endsWith('/parts'));
    expect(signed.map((call) => PartNumbers.parse(call.body).partNumbers.length)).toEqual([
      100, 50,
    ]);
    expect(sent).toHaveLength(150);
  });

  it('sends a part again after a network or server failure, waiting between tries', async () => {
    const { api } = fakeApi(4, 8);
    const { sent, sendPart } = recordingSender([
      () => Promise.reject(new PartUploadError(null)),
      () => Promise.reject(new PartUploadError(503)),
    ]);
    const progress: UploadProgress[] = [];
    await uploadFile({
      api,
      file: new Blob(['01234567']),
      session: BODY,
      sendPart,
      wait: noWait,
      retryDelaysMs: [10, 20, 30],
      onProgress: (each) => progress.push(each),
    });
    expect(noWait.mock.calls.map(([delay]) => delay)).toEqual([10, 20]);
    expect(sent.map((part) => part.text)).toEqual(['0123', '4567']);
    expect(progress.at(-1)).toEqual({ sentBytes: 8, totalBytes: 8 });
  });

  it('gives up once the tries run out, and deletes the session', async () => {
    const { api, calls } = fakeApi(4, 8);
    const failing = () => Promise.reject(new PartUploadError(500));
    const { sendPart } = recordingSender([failing, failing, failing]);
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        session: BODY,
        sendPart,
        wait: noWait,
        retryDelaysMs: [1, 1],
      }),
    ).rejects.toThrow(
      new UploadFailedError('The file could not be sent. Check your connection and try again.'),
    );
    expect(calls.at(-1)).toEqual({
      method: 'DELETE',
      path: `/upload-sessions/${SESSION_ID}`,
      body: undefined,
    });
    expect(calls.some((call) => call.path.endsWith('/complete'))).toBe(false);
  });

  it('does not send again a part storage refused', async () => {
    const { api } = fakeApi(4, 8);
    const { sendPart } = recordingSender([() => Promise.reject(new PartUploadError(400))]);
    await expect(
      uploadFile({ api, file: new Blob(['01234567']), session: BODY, sendPart, wait: noWait }),
    ).rejects.toBeInstanceOf(UploadFailedError);
    expect(noWait).not.toHaveBeenCalled();
  });

  it('signs a part again once when its URL has expired', async () => {
    const { api, calls } = fakeApi(4, 4);
    const { sent, sendPart } = recordingSender([() => Promise.reject(new PartUploadError(403))]);
    await uploadFile({ api, file: new Blob(['0123']), session: BODY, sendPart, wait: noWait });
    expect(calls.filter((call) => call.path.endsWith('/parts'))).toHaveLength(2);
    expect(sent.map((part) => part.url)).toEqual(['https://storage.test/1?signed=2']);

    const second = fakeApi(4, 4);
    const refused = () => Promise.reject(new PartUploadError(403));
    await expect(
      uploadFile({
        api: second.api,
        file: new Blob(['0123']),
        session: BODY,
        sendPart: recordingSender([refused, refused]).sendPart,
        wait: noWait,
      }),
    ).rejects.toBeInstanceOf(UploadFailedError);
  });

  it('stops when cancelled, without completing, and deletes the session', async () => {
    const { api, calls } = fakeApi(4, 8);
    const controller = new AbortController();
    const { sendPart } = recordingSender([
      () => {
        controller.abort();
        return Promise.reject(new DOMException('Stopped', 'AbortError'));
      },
    ]);
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        session: BODY,
        sendPart,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.some((call) => call.path.endsWith('/complete'))).toBe(false);
    expect(calls.at(-1)?.method).toBe('DELETE');
  });

  it("passes on the API's refusal to open a session, with nothing to delete", async () => {
    const tooLarge = json(413, {
      error: {
        code: 'UPLOAD_TOO_LARGE',
        message: 'The file is larger than the limit.',
        requestId: 'req-1',
      },
    });
    const { api, calls } = fakeApi(4, 8, tooLarge);
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        session: BODY,
        sendPart: recordingSender().sendPart,
      }),
    ).rejects.toMatchObject({ status: 413, code: 'UPLOAD_TOO_LARGE' });
    expect(calls).toHaveLength(1);
  });

  it('cuts the last part short', () => {
    expect(partOf(new Blob(['abcdefg']), 3, 3).size).toBe(1);
  });
});

const DELETE_CALL = { method: 'DELETE', path: `/upload-sessions/${SESSION_ID}`, body: undefined };

describe('pausing, a lost connection and resuming', () => {
  const offline = () => Promise.reject(new PartUploadError(null));

  it('keeps the session when paused, so the upload can resume', async () => {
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
        session: BODY,
        sendPart,
        signal: controller.signal,
        resumable: true,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    expect(calls.some((call) => call.path.endsWith('/complete'))).toBe(false);
  });

  it('keeps the session when the connection drops, and says which session it was', async () => {
    const { api, calls } = fakeApi(4, 8);
    const { sendPart } = recordingSender([offline, offline]);
    const opened = vi.fn();
    const failure: unknown = await uploadFile({
      api,
      file: new Blob(['01234567']),
      session: BODY,
      sendPart,
      wait: noWait,
      retryDelaysMs: [1],
      resumable: true,
      onSessionOpened: opened,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ConnectionLostError);
    expect(failure).toMatchObject({ uploadSessionId: SESSION_ID });
    expect(opened).toHaveBeenCalledWith(expect.objectContaining({ id: SESSION_ID }));
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  });

  it('a part storage keeps failing with an answer is a failure, not a lost connection', async () => {
    const { api, calls } = fakeApi(4, 8);
    const failing = () => Promise.reject(new PartUploadError(500));
    const failure: unknown = await uploadFile({
      api,
      file: new Blob(['01234567']),
      session: BODY,
      sendPart: recordingSender([failing, failing]).sendPart,
      wait: noWait,
      retryDelaysMs: [1],
      resumable: true,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(UploadFailedError);
    expect(failure).not.toBeInstanceOf(ConnectionLostError);
    expect(calls.at(-1)).toEqual(DELETE_CALL);
  });

  it('treats an API call that cannot get through as a lost connection too', async () => {
    const { api, calls } = fakeApi(4, 8, undefined, { offlineSigning: true });
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        session: BODY,
        sendPart: recordingSender().sendPart,
        resumable: true,
      }),
    ).rejects.toBeInstanceOf(ConnectionLostError);
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
  });

  it('without resuming, a pause or a lost connection deletes the session and fails plainly', async () => {
    const { api, calls } = fakeApi(4, 8);
    const failure: unknown = await uploadFile({
      api,
      file: new Blob(['01234567']),
      session: BODY,
      sendPart: recordingSender([offline]).sendPart,
      wait: noWait,
      retryDelaysMs: [],
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(UploadFailedError);
    expect(failure).not.toBeInstanceOf(ConnectionLostError);
    expect(failure).toMatchObject({
      message: 'The file could not be sent. Check your connection and try again.',
    });
    expect(calls.at(-1)).toEqual(DELETE_CALL);

    const paused = fakeApi(4, 8);
    const controller = new AbortController();
    await expect(
      uploadFile({
        api: paused.api,
        file: new Blob(['01234567']),
        session: BODY,
        signal: controller.signal,
        sendPart: recordingSender([
          () => {
            controller.abort(new UploadPausedError());
            return Promise.reject(new DOMException('Stopped', 'AbortError'));
          },
        ]).sendPart,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(paused.calls.at(-1)).toEqual(DELETE_CALL);
  });

  it('a cancel still deletes a resumable session', async () => {
    const { api, calls } = fakeApi(4, 8);
    const controller = new AbortController();
    await expect(
      uploadFile({
        api,
        file: new Blob(['01234567']),
        session: BODY,
        signal: controller.signal,
        resumable: true,
        sendPart: recordingSender([
          () => {
            controller.abort();
            return Promise.reject(new DOMException('Stopped', 'AbortError'));
          },
        ]).sendPart,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.at(-1)).toEqual(DELETE_CALL);
  });

  it('resumes with only the parts storage does not hold yet', async () => {
    const { api, calls } = fakeApi(4, 10, undefined, {
      detail: { uploadedParts: [{ partNumber: 2, sizeBytes: 4, etag: '"held-2"' }] },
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
    expect(result.uploadSessionId).toBe(SESSION_ID);
    expect(calls[0]).toEqual({
      method: 'GET',
      path: `/upload-sessions/${SESSION_ID}`,
      body: undefined,
    });
    expect(calls[1]?.body).toEqual({ partNumbers: [1, 3] });
    expect(sent.map((part) => part.text)).toEqual(['0123', '89']);
    expect(calls.at(-1)?.body).toEqual({
      parts: [
        { partNumber: 1, etag: '"etag-1"' },
        { partNumber: 2, etag: '"held-2"' },
        { partNumber: 3, etag: '"etag-3"' },
      ],
    });
    expect(progress[0]).toEqual({ sentBytes: 4, totalBytes: 10 });
    expect(progress.at(-1)).toEqual({ sentBytes: 10, totalBytes: 10 });
  });

  it('refuses to resume a session that is no longer open', async () => {
    const { api, calls } = fakeApi(4, 8, undefined, { detail: { status: 'EXPIRED' } });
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

  it('a resume that cannot reach the API is still a lost connection', async () => {
    const fetchStub = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const api = createApiClient({ baseUrl: BASE, fetch: fetchStub });
    await expect(
      resumeFile({
        api,
        uploadSessionId: SESSION_ID,
        file: new Blob(['0123']),
        sendPart: recordingSender().sendPart,
        resumable: true,
      }),
    ).rejects.toMatchObject({ name: 'ConnectionLostError', uploadSessionId: SESSION_ID });
  });
});

/** Enough of `XMLHttpRequest` for `sendPartWithXhr`; `respond` decides how each request ends. */
function stubXhr(respond: (request: FakeXhr) => void): FakeXhr[] {
  const made: FakeXhr[] = [];
  class Stub extends FakeXhr {
    constructor() {
      super(respond);
      made.push(this);
    }
  }
  vi.stubGlobal('XMLHttpRequest', Stub);
  return made;
}

class FakeXhr extends EventTarget {
  readonly upload = new EventTarget();
  status = 0;
  method = '';
  url = '';
  body: unknown;
  headers: Record<string, string> = {};
  requestHeaders: Record<string, string> = {};
  aborted = false;

  constructor(private readonly respond: (request: FakeXhr) => void) {
    super();
  }

  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }

  send(body: unknown): void {
    this.body = body;
    this.respond(this);
  }

  abort(): void {
    this.aborted = true;
    this.dispatchEvent(new Event('abort'));
  }

  setRequestHeader(name: string, value: string): void {
    this.requestHeaders[name] = value;
  }

  getResponseHeader(name: string): string | null {
    return this.headers[name.toLowerCase()] ?? null;
  }

  progress(loaded: number): void {
    this.upload.dispatchEvent(Object.assign(new Event('progress'), { loaded }));
  }

  finish(status: number, headers: Record<string, string> = {}): void {
    this.status = status;
    this.headers = headers;
    this.dispatchEvent(new Event('load'));
  }
}

describe('sendPartWithXhr', () => {
  const part = (signal = new AbortController().signal, onProgress = vi.fn()) => ({
    url: 'https://storage.test/1',
    body: new Blob(['abc']),
    signal,
    onProgress,
  });

  it('PUTs the part, reports progress and answers its ETag', async () => {
    const made = stubXhr((request) => {
      request.progress(2);
      request.finish(200, { etag: '"abc"' });
    });
    const onProgress = vi.fn();
    await expect(sendPartWithXhr(part(undefined, onProgress))).resolves.toBe('"abc"');
    expect(made[0]?.method).toBe('PUT');
    expect(made[0]?.url).toBe('https://storage.test/1');
    expect(onProgress).toHaveBeenCalledWith(2);
    expect(made[0]?.requestHeaders).toEqual({});
  });

  it('sets the content type a folder file was signed for', async () => {
    const made = stubXhr((request) => {
      request.finish(200, { etag: '"abc"' });
    });
    await sendPartWithXhr({ ...part(), contentType: 'application/octet-stream' });
    expect(made[0]?.requestHeaders).toEqual({ 'Content-Type': 'application/octet-stream' });
  });

  it('fails with the status, on a network error, and without an ETag', async () => {
    stubXhr((request) => {
      request.finish(500);
    });
    await expect(sendPartWithXhr(part())).rejects.toMatchObject({ status: 500 });

    stubXhr((request) => {
      request.dispatchEvent(new Event('error'));
    });
    await expect(sendPartWithXhr(part())).rejects.toMatchObject({ status: null });

    stubXhr((request) => {
      request.finish(200);
    });
    await expect(sendPartWithXhr(part())).rejects.toBeInstanceOf(UploadFailedError);
  });

  it('aborts the request when cancelled', async () => {
    const controller = new AbortController();
    const made = stubXhr(() => undefined);
    const sending = sendPartWithXhr(part(controller.signal));
    controller.abort();
    await expect(sending).rejects.toMatchObject({ name: 'AbortError' });
    expect(made[0]?.aborted).toBe(true);

    await expect(sendPartWithXhr(part(controller.signal))).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});
