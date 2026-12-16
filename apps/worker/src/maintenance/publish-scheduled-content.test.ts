import { tmpdir } from 'node:os';

import { createDatabaseClient } from '@zappyo/database';
import type { ScheduledContentPublishResult, ScheduledPublishResult } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import type { InternalApi } from '#src/common/internal-api.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { publishScheduledContentJob } from './publish-scheduled-content.job.js';

/** Prisma connects on the first query only; this job never queries. */
const UNUSED_DATABASE = createDatabaseClient({
  url: 'postgresql://unused:unused@127.0.0.1:1/unused',
});
const GAME_ID = '0190f0f0-0000-7000-8000-000000000001';
const OTHER_ID = '0190f0f0-0000-7000-8000-000000000002';
const PAGE_ID = '0190f0f0-0000-7000-8000-000000000003';
const POST_ID = '0190f0f0-0000-7000-8000-000000000004';
const NONE: ScheduledContentPublishResult = { published: [] };

function run(internalApi: InternalApi) {
  const captured = captureLogger();
  const outcome = publishScheduledContentJob.run(
    {
      id: '1',
      name: 'publish-scheduled-content',
      data: { payload: {}, requestId: null },
      attemptsMade: 0,
    },
    {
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
    new AbortController().signal,
  );
  return { outcome, lines: captured.lines };
}

function answering(
  games: ScheduledPublishResult,
  calls: string[] = [],
  content: { pages?: ScheduledContentPublishResult; posts?: ScheduledContentPublishResult } = {},
): InternalApi {
  return {
    ...unusedInternalApi(),
    publishScheduled: () => {
      calls.push('games');
      return Promise.resolve(games);
    },
    publishScheduledPages: () => {
      calls.push('pages');
      return Promise.resolve(content.pages ?? NONE);
    },
    publishScheduledPosts: () => {
      calls.push('posts');
      return Promise.resolve(content.posts ?? NONE);
    },
  };
}

describe('publish-scheduled-content', () => {
  it('asks the API once for games, pages and posts, and logs what it published and skipped', async () => {
    const calls: string[] = [];
    const { outcome, lines } = run(
      answering({ published: [GAME_ID], skipped: [OTHER_ID] }, calls, {
        pages: { published: [PAGE_ID] },
        posts: { published: [POST_ID] },
      }),
    );
    await outcome;
    expect(calls.sort()).toEqual(['games', 'pages', 'posts']);
    expect(lines.find((line) => line.msg === 'scheduled pages published')).toMatchObject({
      published: [PAGE_ID],
    });
    expect(lines.find((line) => line.msg === 'scheduled posts published')).toMatchObject({
      published: [POST_ID],
    });
    expect(lines.find((line) => line.msg === 'scheduled games handled')).toMatchObject({
      published: [GAME_ID],
      skipped: [OTHER_ID],
    });
  });

  it('logs nothing extra on a quiet minute', async () => {
    const { outcome, lines } = run(answering({ published: [], skipped: [] }));
    await outcome;
    expect(lines.some((line) => String(line.msg).startsWith('scheduled '))).toBe(false);
  });

  it('fails, to be retried, when the API cannot be reached', async () => {
    const { outcome } = run({
      ...unusedInternalApi(),
      publishScheduled: () => Promise.reject(new Error('connect ECONNREFUSED')),
    });
    await expect(outcome).rejects.toThrow('ECONNREFUSED');
  });

  it('still asks for pages and posts when the games call fails, then fails to be retried', async () => {
    const calls: string[] = [];
    const api = answering({ published: [], skipped: [] }, calls, {
      posts: { published: [POST_ID] },
    });
    const { outcome, lines } = run({
      ...api,
      publishScheduled: () => Promise.reject(new Error('The API answered 500.')),
    });
    await expect(outcome).rejects.toThrow('The API answered 500.');
    expect(calls.sort()).toEqual(['pages', 'posts']);
    expect(lines.find((line) => line.msg === 'scheduled posts published')).toMatchObject({
      published: [POST_ID],
    });
  });
});
