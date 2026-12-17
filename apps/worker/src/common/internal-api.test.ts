import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { createInternalApi, InternalApiError } from './internal-api.js';

const SECRET = 'worker-test-internal-secret-0123456789';
const GAME_ID = '0190f0f0-0000-7000-8000-000000000001';

interface Seen {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
}

let server: Server | undefined;

afterEach(async () => {
  await new Promise<void>((resolve) => {
    if (server === undefined) {
      resolve();
      return;
    }
    server.closeAllConnections();
    server.close(() => {
      resolve();
    });
  });
  server = undefined;
});

/** A stand-in API on a free local port that answers every request with `status` and `body`. */
async function fakeApi(
  status: number,
  body: unknown,
  delayMs = 0,
): Promise<{ baseUrl: string; seen: Seen[] }> {
  const seen: Seen[] = [];
  server = createServer((request, response) => {
    seen.push({ method: request.method, url: request.url, headers: request.headers });
    setTimeout(() => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    }, delayMs);
  });
  const started = server;
  await new Promise<void>((resolve) => {
    started.listen(0, '127.0.0.1', resolve);
  });
  const address = started.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return { baseUrl: `http://127.0.0.1:${String(port)}`, seen };
}

describe('internal API client', () => {
  it('asks the API to publish scheduled games, with the secret, and returns its answer', async () => {
    const { baseUrl, seen } = await fakeApi(200, { data: { published: [GAME_ID], skipped: [] } });
    const api = createInternalApi({ baseUrl, secret: SECRET });

    expect(await api.publishScheduled(new AbortController().signal)).toEqual({
      published: [GAME_ID],
      skipped: [],
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: '/internal/publish-scheduled',
      headers: { 'x-internal-secret': SECRET },
    });
  });

  it.each([
    ['publishScheduledPages', '/internal/pages/publish-scheduled'],
    ['publishScheduledPosts', '/internal/blog/posts/publish-scheduled'],
  ] as const)('%s asks the API at %s and returns its answer', async (method, url) => {
    const { baseUrl, seen } = await fakeApi(200, { data: { published: [GAME_ID] } });
    const api = createInternalApi({ baseUrl, secret: SECRET });
    expect(await api[method](new AbortController().signal)).toEqual({ published: [GAME_ID] });
    expect(seen[0]).toMatchObject({
      method: 'POST',
      url,
      headers: { 'x-internal-secret': SECRET },
    });
  });

  it('asks the API to queue the external URL checks', async () => {
    const { baseUrl, seen } = await fakeApi(200, { data: { queued: 3 } });
    const api = createInternalApi({ baseUrl, secret: SECRET });
    expect(await api.queueExternalChecks(new AbortController().signal)).toEqual({ queued: 3 });
    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: '/internal/external-url-checks',
      headers: { 'x-internal-secret': SECRET },
    });
  });

  it('asks the API to check one game, with its id in the path', async () => {
    const { baseUrl, seen } = await fakeApi(200, { data: { externalCheckStatus: 'INVALID' } });
    const api = createInternalApi({ baseUrl, secret: SECRET });
    expect(await api.checkExternalUrl(GAME_ID, new AbortController().signal)).toEqual({
      externalCheckStatus: 'INVALID',
    });
    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: `/internal/external-url-checks/${GAME_ID}`,
      headers: { 'x-internal-secret': SECRET },
    });
    // An id is encoded, so it can never reach another route.
    await api.checkExternalUrl('../publish-scheduled', new AbortController().signal);
    expect(seen[1]?.url).toBe('/internal/external-url-checks/..%2Fpublish-scheduled');
  });

  it('asks the API to purge inactive builds', async () => {
    const purge = await fakeApi(200, { data: { deleted: [GAME_ID] } });
    expect(
      await createInternalApi({ baseUrl: purge.baseUrl, secret: SECRET }).purgeInactiveBuilds(
        new AbortController().signal,
      ),
    ).toEqual({ deleted: [GAME_ID] });
    expect(purge.seen[0]).toMatchObject({
      method: 'POST',
      url: '/internal/purge-inactive-builds',
      headers: { 'x-internal-secret': SECRET },
    });
  });

  it('asks the API to build the SEO reports', async () => {
    const build = await fakeApi(200, { data: { missingMetadata: 2, brokenLinks: 1 } });
    expect(
      await createInternalApi({ baseUrl: build.baseUrl, secret: SECRET }).buildSeoReports(
        new AbortController().signal,
      ),
    ).toEqual({ missingMetadata: 2, brokenLinks: 1 });
    expect(build.seen[0]).toMatchObject({
      method: 'POST',
      url: '/internal/seo/reports/build',
      headers: { 'x-internal-secret': SECRET },
    });
  });

  it('asks the API to requeue stuck builds', async () => {
    const requeue = await fakeApi(200, { data: { requeued: [] } });
    expect(
      await createInternalApi({ baseUrl: requeue.baseUrl, secret: SECRET }).requeueStuckBuilds(
        new AbortController().signal,
      ),
    ).toEqual({ requeued: [] });
    expect(requeue.seen[0]).toMatchObject({
      method: 'POST',
      url: '/internal/requeue-stuck-builds',
      headers: { 'x-internal-secret': SECRET },
    });
  });

  it('asks the API to refresh the game rankings after new scores', async () => {
    const refresh = await fakeApi(200, { data: { tags: ['games', 'home'] } });
    expect(
      await createInternalApi({ baseUrl: refresh.baseUrl, secret: SECRET }).refreshGameRankings(
        new AbortController().signal,
      ),
    ).toEqual({ tags: ['games', 'home'] });
    expect(refresh.seen[0]).toMatchObject({
      method: 'POST',
      url: '/internal/analytics/refresh-rankings',
      headers: { 'x-internal-secret': SECRET },
    });
  });

  it('fails on a refusal or an answer of the wrong shape, so the job is retried', async () => {
    const refused = await fakeApi(403, { error: { code: 'FORBIDDEN' } });
    await expect(
      createInternalApi({ baseUrl: refused.baseUrl, secret: SECRET }).publishScheduled(
        new AbortController().signal,
      ),
    ).rejects.toThrow(new InternalApiError('The API answered 403 to /internal/publish-scheduled.'));
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    server = undefined;

    const odd = await fakeApi(200, { data: { published: 'all' } });
    await expect(
      createInternalApi({ baseUrl: odd.baseUrl, secret: SECRET }).publishScheduled(
        new AbortController().signal,
      ),
    ).rejects.toThrow(/unexpected shape/);
  });

  it('gives up at its timeout, and when the job is stopped', async () => {
    const { baseUrl } = await fakeApi(200, { data: { published: [], skipped: [] } }, 2_000);
    await expect(
      createInternalApi({ baseUrl, secret: SECRET, timeoutMs: 50 }).publishScheduled(
        new AbortController().signal,
      ),
    ).rejects.toThrow(/aborted|timeout/i);

    const stop = new AbortController();
    const call = createInternalApi({ baseUrl, secret: SECRET }).publishScheduled(stop.signal);
    stop.abort();
    await expect(call).rejects.toThrow(/abort/i);
  });
});
