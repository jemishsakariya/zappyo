/**
 * P2-PL-04: every kind of game file is served with the right Content-Type, Content-Encoding and
 * Cache-Control, and arrives byte for byte as stored, so nothing is compressed twice (or decompressed on
 * the way). The expected headers are the table in `@zappyo/test-fixtures` (`gameHeaderSamples()`).
 *
 * Two ways to run it:
 * - Locally and in CI (the default): the samples are put in Garage with their headers and fetched through
 *   the `proxy` service on port 8080.
 * - Against staging or production: publish `game-header-samples.zip` (`pnpm fixtures` writes it) as a game,
 *   then set `GAME_HEADERS_TEST_BASE_URL` to its build folder, for example
 *   `https://{gameKey}.play.zappyo.games/{buildId}/`. Nothing is uploaded then; only the requests run, so
 *   the check covers the CDN as well. `GAME_HEADERS_TEST_CONNECT_TO=<address>:<port>` connects there
 *   instead of the host's own address (the production-stack check, `pnpm prod:check`), still sending the
 *   host name and checking its certificate.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { createStorage, parseStorageConfig, storageKeys } from '@zappyo/storage';
import { gameHeaderSamples } from '@zappyo/test-fixtures';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { getRaw, parseConnectTo } from './support/http.js';

const env = inject('proxyTestEnv');
const remoteBaseUrl = inject('gameHeadersBaseUrl');
const connectTo = parseConnectTo(inject('gameHeadersConnectTo'));
const samples = gameHeaderSamples();

/** The local proxy from docker-compose.yml. */
const LOCAL_PROXY = 'http://127.0.0.1:8080';
const gameKey = `ph${randomBytes(6).toString('hex')}`;
const buildId = randomUUID();

const storage = remoteBaseUrl === undefined ? createStorage(parseStorageConfig(env)) : undefined;

/** Where each sample is fetched from, and the Host header to send (for the local `*.localhost` hosts). */
function locate(path: string): { url: string; host?: string; connectTo?: typeof connectTo } {
  if (remoteBaseUrl !== undefined) {
    return { url: new URL(path, remoteBaseUrl).toString(), connectTo };
  }
  return {
    url: `${LOCAL_PROXY}/${buildId}/${path}`,
    host: `${gameKey}.games.localhost:8080`,
  };
}

beforeAll(async () => {
  if (storage === undefined) {
    return;
  }
  for (const sample of samples) {
    await storage.putObject(
      'games',
      storageKeys.buildFile(gameKey, buildId, sample.path),
      sample.data,
      {
        contentType: sample.contentType,
        contentEncoding: sample.contentEncoding,
        cacheControl: sample.cacheControl,
      },
    );
  }
});

afterAll(async () => {
  if (storage !== undefined) {
    await storage.deletePrefix('games', `games/${gameKey}/`);
    storage.close();
  }
});

describe.each(samples)('$path', (sample) => {
  it('is served with its Content-Type, Content-Encoding and Cache-Control', async () => {
    const response = await getRaw(locate(sample.path), { 'accept-encoding': 'gzip, deflate, br' });
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe(sample.contentType);
    expect(response.headers['content-encoding']).toBe(sample.contentEncoding);
    expect(response.headers['cache-control']).toBe(sample.cacheControl);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('arrives exactly as stored, whatever encodings the browser accepts', async () => {
    for (const acceptEncoding of ['gzip, deflate, br', 'identity']) {
      const response = await getRaw(locate(sample.path), { 'accept-encoding': acceptEncoding });
      expect(response.headers['content-encoding'], acceptEncoding).toBe(sample.contentEncoding);
      expect(response.body.equals(sample.data), acceptEncoding).toBe(true);
    }
  });
});
