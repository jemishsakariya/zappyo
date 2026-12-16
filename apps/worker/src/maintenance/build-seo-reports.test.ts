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

import { buildSeoReportsJob } from './build-seo-reports.job.js';

/** Prisma connects on the first query only; this job never queries. */
const UNUSED_DATABASE = createDatabaseClient({
  url: 'postgresql://unused:unused@127.0.0.1:1/unused',
});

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

const JOB = {
  id: '1',
  name: 'build-seo-reports',
  data: { payload: {}, requestId: null },
  attemptsMade: 0,
};

describe('build-seo-reports (daily, or on request)', () => {
  it('asks the API once to build the reports, and logs what they found', async () => {
    let calls = 0;
    const { services, lines } = servicesWith({
      ...unusedInternalApi(),
      buildSeoReports: () => {
        calls += 1;
        return Promise.resolve({ missingMetadata: 3, brokenLinks: 1 });
      },
    });
    await buildSeoReportsJob.run(JOB, services, new AbortController().signal);
    expect(calls).toBe(1);
    expect(lines.find((line) => line.msg === 'SEO reports built')).toMatchObject({
      missingMetadata: 3,
      brokenLinks: 1,
    });
  });

  it('fails, to be retried, when the API cannot be reached', async () => {
    const { services } = servicesWith(unusedInternalApi());
    await expect(
      buildSeoReportsJob.run(JOB, services, new AbortController().signal),
    ).rejects.toThrow(/does not call the API/u);
  });
});
