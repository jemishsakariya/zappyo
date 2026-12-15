import { tmpdir } from 'node:os';

import { createDatabaseClient } from '@zappyo/database';
import { describe, expect, it } from 'vitest';

import type { InternalApi } from '#src/common/internal-api.js';
import { checkExternalUrlJob } from '#src/game-processing/check-external-url.job.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { checkExternalUrlsJob } from './check-external-urls.job.js';

/** Prisma connects on the first query only; these jobs never query. */
const UNUSED_DATABASE = createDatabaseClient({
  url: 'postgresql://unused:unused@127.0.0.1:1/unused',
});
const GAME_ID = '0190f0f0-0000-7000-8000-000000000001';

function servicesWith(internalApi: InternalApi) {
  const captured = captureLogger();
  return {
    lines: captured.lines,
    services: {
      logger: captured.logger,
      database: UNUSED_DATABASE,
      email: captureEmails().transport,
      storage: unusedStorage(),
      clamav: unusedClamav(),
      tempDir: tmpdir(),
      internalApi,
      website: null,
      now: () => new Date(),
    },
  };
}

describe('check-external-urls (the daily fan-out)', () => {
  it('asks the API once to queue the checks, and logs how many', async () => {
    let calls = 0;
    const { services, lines } = servicesWith({
      ...unusedInternalApi(),
      queueExternalChecks: () => {
        calls += 1;
        return Promise.resolve({ queued: 4 });
      },
    });
    await checkExternalUrlsJob.run(
      {
        id: '1',
        name: 'check-external-urls',
        data: { payload: {}, requestId: null },
        attemptsMade: 0,
      },
      services,
      new AbortController().signal,
    );
    expect(calls).toBe(1);
    expect(lines.find((line) => line.msg === 'external game URL checks queued')).toMatchObject({
      queued: 4,
    });
  });

  it('fails, to be retried, when the API cannot be reached', async () => {
    const { services } = servicesWith({
      ...unusedInternalApi(),
      queueExternalChecks: () => Promise.reject(new Error('connect ECONNREFUSED')),
    });
    await expect(
      checkExternalUrlsJob.run(
        {
          id: '1',
          name: 'check-external-urls',
          data: { payload: {}, requestId: null },
          attemptsMade: 0,
        },
        services,
        new AbortController().signal,
      ),
    ).rejects.toThrow('ECONNREFUSED');
  });
});

describe('check-external-url (one game)', () => {
  function runFor(internalApi: InternalApi) {
    const { services, lines } = servicesWith(internalApi);
    const outcome = checkExternalUrlJob.run(
      {
        id: '2',
        name: 'check-external-url',
        data: { payload: { gameId: GAME_ID, date: '2026-12-06' }, requestId: null },
        attemptsMade: 0,
      },
      services,
      new AbortController().signal,
    );
    return { outcome, lines };
  }

  it('asks the API to check the game and warns about a failing URL', async () => {
    const asked: string[] = [];
    const { outcome, lines } = runFor({
      ...unusedInternalApi(),
      checkExternalUrl: (gameId) => {
        asked.push(gameId);
        return Promise.resolve({ externalCheckStatus: 'INVALID' });
      },
    });
    await outcome;
    expect(asked).toEqual([GAME_ID]);
    expect(lines.find((line) => line.msg === 'external game URL checked')).toMatchObject({
      level: 'warn',
      gameId: GAME_ID,
      externalCheckStatus: 'INVALID',
    });
  });

  it('logs a passing URL as info, and a game the API skipped', async () => {
    const valid = runFor({
      ...unusedInternalApi(),
      checkExternalUrl: () => Promise.resolve({ externalCheckStatus: 'VALID' }),
    });
    await valid.outcome;
    expect(valid.lines.find((line) => line.msg === 'external game URL checked')).toMatchObject({
      level: 'info',
    });

    const skipped = runFor({
      ...unusedInternalApi(),
      checkExternalUrl: () => Promise.resolve({ externalCheckStatus: null }),
    });
    await skipped.outcome;
    expect(skipped.lines.some((line) => line.msg === 'external game URL not checked')).toBe(true);
  });

  it('fails, to be retried, when the API cannot be reached', async () => {
    const { outcome } = runFor({
      ...unusedInternalApi(),
      checkExternalUrl: () => Promise.reject(new Error('connect ECONNREFUSED')),
    });
    await expect(outcome).rejects.toThrow('ECONNREFUSED');
  });
});
