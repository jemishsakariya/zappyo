import { tmpdir } from 'node:os';

import { createDatabaseClient } from '@zappyo/database';
import { REVALIDATE_MAX_TAGS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import type { Website } from '#src/common/website.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { revalidateWebCacheJob } from './revalidate-web-cache.job.js';

/** Prisma connects on the first query only; this job never queries. */
const UNUSED_DATABASE = createDatabaseClient({
  url: 'postgresql://unused:unused@127.0.0.1:1/unused',
});

function run(tags: string[], website: Website | null) {
  const captured = captureLogger();
  const outcome = revalidateWebCacheJob.run(
    {
      id: '1',
      name: 'revalidate-web-cache',
      data: { payload: { tags }, requestId: 'req-1' },
      attemptsMade: 0,
    },
    {
      logger: captured.logger,
      database: UNUSED_DATABASE,
      email: captureEmails().transport,
      storage: unusedStorage(),
      clamav: unusedClamav(),
      tempDir: tmpdir(),
      internalApi: unusedInternalApi(),
      website,
      now: () => new Date(),
    },
    new AbortController().signal,
  );
  return { outcome, lines: captured.lines };
}

function recording(calls: string[][]): Website {
  return {
    revalidate: (tags) => {
      calls.push([...tags]);
      return Promise.resolve({ refreshed: [...tags] });
    },
  };
}

describe('revalidate-web-cache', () => {
  it(`sends at most ${String(REVALIDATE_MAX_TAGS)} tags per call, each tag once`, async () => {
    const calls: string[][] = [];
    const tags = Array.from(
      { length: REVALIDATE_MAX_TAGS + 20 },
      (_, index) => `game:g${String(index)}`,
    );
    const { outcome, lines } = run([...tags, 'game:g0'], recording(calls));
    await outcome;
    expect(calls.map((call) => call.length)).toEqual([REVALIDATE_MAX_TAGS, 20]);
    expect(calls.flat()).toEqual(tags);
    expect(lines.find((line) => line['msg'] === 'website cache refreshed')).toMatchObject({
      refreshed: REVALIDATE_MAX_TAGS + 20,
    });
  });

  it('only warns when the website address is not configured', async () => {
    const { outcome, lines } = run(['home'], null);
    await outcome;
    expect(lines.find((line) => String(line['msg']).includes('WEB_INTERNAL_URL'))).toMatchObject({
      level: 'warn',
    });
  });
});
