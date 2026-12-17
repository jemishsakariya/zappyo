/**
 * The website client's upper bound (P8-BE-07): a website that takes the request and never answers is given
 * up at the timeout, and the job is retried later (`WebsiteUnavailableError`).
 */
import { createServer, type Server } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { createWebsite, WebsiteUnavailableError } from './website.js';

const SECRET = 'worker-test-revalidate-secret-0123456789';

let server: Server | undefined;

afterEach(async () => {
  const running = server;
  server = undefined;
  if (running === undefined) {
    return;
  }
  running.closeAllConnections();
  await new Promise<void>((resolve) => {
    running.close(() => {
      resolve();
    });
  });
});

/** A stand-in website that reads every request and never answers it. */
async function silentWebsite(): Promise<string> {
  const started = createServer((request) => {
    request.resume();
  });
  server = started;
  await new Promise<void>((resolve) => {
    started.listen(0, '127.0.0.1', resolve);
  });
  const address = started.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return `http://127.0.0.1:${String(port)}`;
}

describe('website client', () => {
  it('gives up at its timeout when the website never answers', async () => {
    const website = createWebsite({
      baseUrl: await silentWebsite(),
      secret: SECRET,
      timeoutMs: 100,
    });
    const startedAt = Date.now();

    const failure: unknown = await website
      .revalidate(['games'], new AbortController().signal)
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(WebsiteUnavailableError);
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });

  it('stops at once when the job is stopped', async () => {
    const website = createWebsite({ baseUrl: await silentWebsite(), secret: SECRET });
    const stop = new AbortController();
    const call = website.revalidate(['games'], stop.signal);
    stop.abort();
    await expect(call).rejects.toBeInstanceOf(WebsiteUnavailableError);
  });
});
