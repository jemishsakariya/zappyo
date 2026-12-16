import { afterEach, describe, expect, it, vi } from 'vitest';

import { UploadFailedError } from './errors.js';
import { sendPartWithXhr } from './xhr-part-sender.js';

afterEach(() => {
  vi.unstubAllGlobals();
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
