import { tmpdir } from 'node:os';

import { createDatabaseClient } from '@zappyo/database';
import { describe, expect, it } from 'vitest';

import type { InternalApi } from '#src/common/internal-api.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { purgeInactiveBuildsJob } from './purge-inactive-builds.job.js';
import { requeueStuckBuildsJob } from './requeue-stuck-builds.job.js';

/** Prisma connects on the first query only; these jobs never query. */
const UNUSED_DATABASE = createDatabaseClient({
  url: 'postgresql://unused:unused@127.0.0.1:1/unused',
});
const BUILD_ID = '0190f0f0-0000-7000-8000-000000000002';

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

function jobOf(name: string) {
  return { id: '1', name, data: { payload: {}, requestId: null }, attemptsMade: 0 };
}

describe('purge-inactive-builds (daily)', () => {
  it('asks the API once to purge, and logs how many builds it deleted', async () => {
    let calls = 0;
    const { services, lines } = servicesWith({
      ...unusedInternalApi(),
      purgeInactiveBuilds: () => {
        calls += 1;
        return Promise.resolve({ deleted: [BUILD_ID] });
      },
    });
    await purgeInactiveBuildsJob.run(
      jobOf('purge-inactive-builds'),
      services,
      new AbortController().signal,
    );
    expect(calls).toBe(1);
    expect(lines.find((line) => line.msg === 'inactive builds purged')).toMatchObject({
      deleted: 1,
    });
  });

  it('fails, to be retried, when the API cannot be reached', async () => {
    const { services } = servicesWith(unusedInternalApi());
    await expect(
      purgeInactiveBuildsJob.run(
        jobOf('purge-inactive-builds'),
        services,
        new AbortController().signal,
      ),
    ).rejects.toThrow(/does not call the API/u);
  });
});

describe('requeue-stuck-builds (every 5 minutes)', () => {
  it('asks the API once, and logs how many builds it queued again', async () => {
    let calls = 0;
    const { services, lines } = servicesWith({
      ...unusedInternalApi(),
      requeueStuckBuilds: () => {
        calls += 1;
        return Promise.resolve({ requeued: [BUILD_ID, BUILD_ID] });
      },
    });
    await requeueStuckBuildsJob.run(
      jobOf('requeue-stuck-builds'),
      services,
      new AbortController().signal,
    );
    expect(calls).toBe(1);
    expect(lines.find((line) => line.msg === 'stuck builds checked')).toMatchObject({
      requeued: 2,
    });
  });

  it('fails, to be retried, when the API cannot be reached', async () => {
    const { services } = servicesWith(unusedInternalApi());
    await expect(
      requeueStuckBuildsJob.run(
        jobOf('requeue-stuck-builds'),
        services,
        new AbortController().signal,
      ),
    ).rejects.toThrow(/does not call the API/u);
  });
});
