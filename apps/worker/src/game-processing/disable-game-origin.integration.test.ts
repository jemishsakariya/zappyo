import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';

import { UnrecoverableError } from 'bullmq';
import { afterEach, describe, expect, it } from 'vitest';

import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { createEdgeCache, type EdgeCache } from '../common/edge-cache.js';
import { disableGameOriginJob } from './disable-game-origin.job.js';

const database = useTestDatabase();

const ZONE_ID = 'fedcba9876543210fedcba9876543210';
const TOKEN = 'integration-purge-token-0123456789';

/** A stand-in of Cloudflare's purge API on this machine (tests never reach Cloudflare). */
interface PurgeStandIn {
  edgeCache: EdgeCache;
  received: Array<{ url: string; authorization: string | undefined; body: string }>;
}

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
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

async function purgeStandIn(status: number, answer: unknown): Promise<PurgeStandIn> {
  const received: PurgeStandIn['received'] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      received.push({
        url: request.url ?? '',
        authorization: request.headers.authorization,
        body: Buffer.concat(chunks).toString('utf8'),
      });
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer));
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return {
    received,
    edgeCache: createEdgeCache({
      apiUrl: `http://127.0.0.1:${String(port)}/client/v4`,
      zoneId: ZONE_ID,
      token: TOKEN,
      gameDomain: 'play.zappyo.test',
    }),
  };
}

async function run(gameId: string, edgeCache?: EdgeCache) {
  const captured = captureLogger();
  await disableGameOriginJob.run(
    {
      id: '1',
      name: 'disable-game-origin',
      data: { payload: { gameId }, requestId: null },
      attemptsMade: 0,
    },
    {
      logger: captured.logger,
      database: database.client,
      email: captureEmails().transport,
      storage: unusedStorage(),
      clamav: unusedClamav(),
      tempDir: tmpdir(),
      internalApi: unusedInternalApi(),
      website: null,
      ...(edgeCache === undefined ? {} : { edgeCache }),
      now: () => new Date(),
    },
    new AbortController().signal,
  );
  return captured.lines;
}

async function createGame(isDisabled: boolean) {
  const key = randomBytes(5).toString('hex');
  return database.client.game.create({
    data: {
      gameKey: `g${key}`,
      slug: `game-${key}`,
      title: 'Disabled',
      integrationMethod: 'ZIP_UPLOAD',
      isDisabled,
    },
  });
}

describe('disable-game-origin', () => {
  it('finds nothing to purge while no CDN is configured, and says so', async () => {
    const game = await createGame(true);
    const lines = await run(game.id);
    expect(
      lines.find((line) => String(line.msg).startsWith('no CDN is configured; nothing to purge')),
    ).toMatchObject({ gameId: game.id, gameKey: game.gameKey });
  });

  it('does nothing for a game that was enabled again, or no longer exists', async () => {
    const game = await createGame(false);
    for (const gameId of [game.id, '0190f0f0-0000-7000-8000-00000000000c']) {
      const lines = await run(gameId);
      expect(
        lines.find((line) => line.msg === 'game is not disabled; nothing to purge'),
      ).toMatchObject({ gameId });
    }
  });

  it('purges the disabled game’s host from Cloudflare’s edge', async () => {
    const game = await createGame(true);
    const cloudflare = await purgeStandIn(200, { success: true, errors: [], result: { id: 'p1' } });

    const lines = await run(game.id, cloudflare.edgeCache);

    expect(cloudflare.received).toEqual([
      {
        url: `/client/v4/zones/${ZONE_ID}/purge_cache`,
        authorization: `Bearer ${TOKEN}`,
        body: JSON.stringify({ hosts: [`${game.gameKey}.play.zappyo.test`] }),
      },
    ]);
    expect(lines.find((line) => line.msg === 'game host purged from the edge cache')).toMatchObject(
      { gameId: game.id, host: `${game.gameKey}.play.zappyo.test` },
    );
    expect(JSON.stringify(lines)).not.toContain(TOKEN);
  });

  it('purges nothing for a game that was enabled again', async () => {
    const game = await createGame(false);
    const cloudflare = await purgeStandIn(200, { success: true });
    await run(game.id, cloudflare.edgeCache);
    expect(cloudflare.received).toEqual([]);
  });

  it('is retried while Cloudflare fails, and stops for good when it refuses the token', async () => {
    const game = await createGame(true);
    const busy = await purgeStandIn(503, { success: false, errors: [] });
    const retried: unknown = await run(game.id, busy.edgeCache).catch((error: unknown) => error);
    expect(retried).toBeInstanceOf(Error);
    expect(retried).not.toBeInstanceOf(UnrecoverableError);

    const refusing = await purgeStandIn(403, {
      success: false,
      errors: [{ code: 10000, message: 'Authentication error' }],
    });
    await expect(run(game.id, refusing.edgeCache)).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
