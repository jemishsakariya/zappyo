import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';

import { describe, expect, it } from 'vitest';

import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { disableGameOriginJob } from './disable-game-origin.job.js';

const database = useTestDatabase();

async function run(gameId: string) {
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
});
