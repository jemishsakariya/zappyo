/**
 * The Cloudflare purge client (P8-PL-05) against a stand-in of Cloudflare's API on this machine: tests
 * never reach Cloudflare.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { createEdgeCache, EdgeCacheRefusedError, EdgeCacheUnavailableError } from './edge-cache.js';

const ZONE_ID = '0123456789abcdef0123456789abcdef';
const TOKEN = 'test-purge-token-0123456789';

interface Received {
  method: string;
  url: string;
  authorization: string | undefined;
  body: unknown;
}

const servers: Server[] = [];

afterEach(async () => {
  const running = servers.splice(0);
  await Promise.all(
    running.map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => {
            resolve();
          });
        }),
    ),
  );
});

/** Starts a server on a free port of this machine and answers with its API address. */
async function listen(started: Server): Promise<string> {
  servers.push(started);
  await new Promise<void>((resolve) => {
    started.listen(0, '127.0.0.1', resolve);
  });
  const address = started.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return `http://127.0.0.1:${String(port)}/client/v4`;
}

function readBody(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    });
  });
}

/** A stand-in Cloudflare API that answers every request with `status` and `body`, and keeps what it got. */
async function standIn(
  status: number,
  body: unknown,
): Promise<{ apiUrl: string; received: Received[] }> {
  const received: Received[] = [];
  const started = createServer((request, response) => {
    void readBody(request).then((parsed) => {
      received.push({
        method: request.method ?? '',
        url: request.url ?? '',
        authorization: request.headers.authorization,
        body: parsed,
      });
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    });
  });
  return { apiUrl: await listen(started), received };
}

function edgeCacheFor(apiUrl: string, timeoutMs?: number) {
  return createEdgeCache({
    apiUrl,
    zoneId: ZONE_ID,
    token: TOKEN,
    gameDomain: 'play.zappyo.test:8443',
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
}

describe('edge cache (Cloudflare purge)', () => {
  it('purges the game’s host in the zone with the token', async () => {
    const cloudflare = await standIn(200, {
      success: true,
      errors: [],
      messages: [],
      result: { id: 'purge-1' },
    });

    const answer = await edgeCacheFor(cloudflare.apiUrl).purgeGame(
      'gabc123',
      new AbortController().signal,
    );

    expect(answer).toEqual({ host: 'gabc123.play.zappyo.test' });
    expect(cloudflare.received).toEqual([
      {
        method: 'POST',
        url: `/client/v4/zones/${ZONE_ID}/purge_cache`,
        authorization: `Bearer ${TOKEN}`,
        body: { hosts: ['gabc123.play.zappyo.test'] },
      },
    ]);
  });

  it('is worth retrying when Cloudflare fails or limits the rate', async () => {
    for (const status of [500, 503, 429]) {
      const cloudflare = await standIn(status, {
        success: false,
        errors: [{ code: 1, message: 'busy' }],
      });
      const failure: unknown = await edgeCacheFor(cloudflare.apiUrl)
        .purgeGame('gabc123', new AbortController().signal)
        .catch((error: unknown) => error);
      expect(failure, String(status)).toBeInstanceOf(EdgeCacheUnavailableError);
    }
  });

  it('is refused for good on a wrong token or zone, naming Cloudflare’s reason', async () => {
    const forbidden = await standIn(403, {
      success: false,
      errors: [{ code: 10000, message: 'Authentication error' }],
    });
    const failure: unknown = await edgeCacheFor(forbidden.apiUrl)
      .purgeGame('gabc123', new AbortController().signal)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(EdgeCacheRefusedError);
    expect(String(failure)).toContain('10000 Authentication error');
    expect(String(failure)).not.toContain(TOKEN);
  });

  it('treats an answer of success false as a refusal', async () => {
    const cloudflare = await standIn(200, {
      success: false,
      errors: [{ code: 1134, message: 'Not entitled' }],
    });
    await expect(
      edgeCacheFor(cloudflare.apiUrl).purgeGame('gabc123', new AbortController().signal),
    ).rejects.toBeInstanceOf(EdgeCacheRefusedError);
  });

  it('gives up at its timeout, and at once when the job is stopped', async () => {
    const apiUrl = await listen(
      createServer((request) => {
        request.resume();
      }),
    );

    const startedAt = Date.now();
    await expect(
      edgeCacheFor(apiUrl, 100).purgeGame('gabc123', new AbortController().signal),
    ).rejects.toBeInstanceOf(EdgeCacheUnavailableError);
    expect(Date.now() - startedAt).toBeLessThan(2_000);

    const stop = new AbortController();
    const call = edgeCacheFor(apiUrl).purgeGame('gabc123', stop.signal);
    stop.abort();
    await expect(call).rejects.toBeInstanceOf(EdgeCacheUnavailableError);
  });

  it('cannot be reached: worth retrying', async () => {
    await expect(
      edgeCacheFor('http://127.0.0.1:1/client/v4').purgeGame(
        'gabc123',
        new AbortController().signal,
      ),
    ).rejects.toBeInstanceOf(EdgeCacheUnavailableError);
  });
});
