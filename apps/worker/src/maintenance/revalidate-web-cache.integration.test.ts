/**
 * P3-BE-07: `revalidate-web-cache` on real BullMQ queues, against a local stand-in for the website's
 * `POST /internal/revalidate`. The spec's retries are shortened; the handler is the real one.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';

import { REVALIDATE_SECRET_HEADER, REVALIDATE_WEB_CACHE, defineJobSpec } from '@zappyo/validation';
import { afterEach, describe, expect, it } from 'vitest';

import { defineJob } from '#src/common/define-job.js';
import { createWorkerRuntime, type WorkerRuntime } from '#src/common/runtime.js';
import { createWebsite, type Website } from '#src/common/website.js';
import { DEFAULT_CONCURRENCY } from '#src/config/config.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  type CapturedLogger,
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
  useTestQueues,
  waitForState,
} from '#test/helpers/test-worker.js';

import { revalidateWebCache } from './revalidate-web-cache.job.js';

const database = useTestDatabase();
const queues = useTestQueues();
const SECRET = 'worker-revalidate-test-secret-0123456789';

/** The real job, retried quickly. */
const QUICK_SPEC = defineJobSpec({
  ...REVALIDATE_WEB_CACHE,
  attempts: 3,
  backoff: { type: 'fixed', delayMs: 50 },
});

interface Call {
  secret: string | undefined;
  tags: unknown;
}

/** A stand-in website that answers each call with the next status in `statuses` (then 200). */
async function startWebsite(
  statuses: number[],
): Promise<{ server: Server; url: string; calls: Call[] }> {
  const calls: Call[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const tags: unknown =
        typeof body === 'object' && body !== null ? Reflect.get(body, 'tags') : undefined;
      const header = request.headers[REVALIDATE_SECRET_HEADER];
      calls.push({ secret: typeof header === 'string' ? header : undefined, tags });
      const status = statuses.shift() ?? 200;
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify(
          status === 200
            ? { refreshed: tags }
            : { error: { code: 'VALIDATION_ERROR', message: 'Some tags are not known.' } },
        ),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address: AddressInfo | string | null = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return { server, url: `http://127.0.0.1:${String(port)}`, calls };
}

const opened: Array<{ close: () => Promise<void> }> = [];
afterEach(async () => {
  for (const item of opened.splice(0)) {
    await item.close();
  }
});

function runtimeWith(website: Website, captured: CapturedLogger): WorkerRuntime {
  const runtime = createWorkerRuntime({
    redisUrl: queues.redisUrl,
    prefix: queues.prefix,
    services: {
      logger: captured.logger,
      database: database.client,
      email: captureEmails().transport,
      storage: unusedStorage(),
      clamav: unusedClamav(),
      tempDir: tmpdir(),
      internalApi: unusedInternalApi(),
      website,
      now: () => new Date(),
    },
    jobs: [defineJob(QUICK_SPEC, revalidateWebCache)],
    concurrency: DEFAULT_CONCURRENCY,
    shutdownTimeoutMs: 5_000,
    queues: ['maintenance'],
  });
  opened.push(runtime);
  return runtime;
}

describe('revalidate-web-cache', () => {
  it('sends the tags with the secret, and retries while the website is restarting', async () => {
    const site = await startWebsite([503, 502]);
    opened.push({
      close: () => new Promise<void>((resolve) => site.server.close(() => resolve())),
    });
    const captured = captureLogger();
    const runtime = runtimeWith(createWebsite({ baseUrl: site.url, secret: SECRET }), captured);
    await runtime.start();

    const job = await queues.add(QUICK_SPEC, { tags: ['home', 'game:car-racing'] });
    const done = await waitForState(queues.queue('maintenance'), job.id ?? '', ['completed']);

    expect(done.attemptsMade).toBe(3);
    expect(site.calls).toHaveLength(3);
    for (const call of site.calls) {
      expect(call).toEqual({ secret: SECRET, tags: ['home', 'game:car-racing'] });
    }
  });

  it('fails after its last attempt when the website stays down, and logs it at error', async () => {
    const site = await startWebsite([]);
    const { url } = site;
    await new Promise<void>((resolve) => site.server.close(() => resolve()));
    const captured = captureLogger();
    const runtime = runtimeWith(createWebsite({ baseUrl: url, secret: SECRET }), captured);
    await runtime.start();

    const job = await queues.add(QUICK_SPEC, { tags: ['home'] });
    const failed = await waitForState(queues.queue('maintenance'), job.id ?? '', ['failed']);

    expect(failed.attemptsMade).toBe(3);
    expect(failed.failedReason).toContain('could not be reached');
    expect(
      captured.lines.find((line) => line['msg'] === 'job failed and will not be retried'),
    ).toMatchObject({ level: 'error', jobName: 'revalidate-web-cache' });
  });

  it('stops at once when the website refuses the call', async () => {
    const site = await startWebsite([400, 400, 400]);
    opened.push({
      close: () => new Promise<void>((resolve) => site.server.close(() => resolve())),
    });
    const captured = captureLogger();
    const runtime = runtimeWith(createWebsite({ baseUrl: site.url, secret: SECRET }), captured);
    await runtime.start();

    const job = await queues.add(QUICK_SPEC, { tags: ['game:gone'] });
    const failed = await waitForState(queues.queue('maintenance'), job.id ?? '', ['failed']);

    expect(failed.attemptsMade).toBe(1);
    expect(site.calls).toHaveLength(1);
    expect(
      captured.lines.find(
        (line) => line['msg'] === 'the website refused the cache refresh; not retried',
      ),
    ).toMatchObject({ level: 'error' });
  });
});
