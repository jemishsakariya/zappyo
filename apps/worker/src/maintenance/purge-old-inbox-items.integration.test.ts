import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';

import type { InboxStatus } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import { purgeOldInboxItemsJob } from './purge-old-inbox-items.job.js';

const database = useTestDatabase();
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-17T04:45:00Z');

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * DAY_MS);
}

/** Runs the job once; returns how many messages and reports it reported deleting. */
async function run(): Promise<{ contactMessages: unknown; gameReports: unknown }> {
  const captured = captureLogger();
  await purgeOldInboxItemsJob.run(
    {
      id: '1',
      name: 'purge-old-inbox-items',
      data: { payload: {}, requestId: null },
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
      now: () => NOW,
    },
    new AbortController().signal,
  );
  const summary = captured.lines.find((line) => line.msg === 'old closed inbox items deleted');
  return { contactMessages: summary?.contactMessages, gameReports: summary?.gameReports };
}

/** One inbox item: when it arrived, its status and when it was closed. */
interface ItemSpec {
  name: string;
  status: InboxStatus;
  createdDaysAgo: number;
  resolvedDaysAgo?: number;
}

/** Items on both sides of the 730-day line; the `goes-*` ones are the only ones past the retention. */
const ITEMS: readonly ItemSpec[] = [
  { name: 'goes-resolved', status: 'RESOLVED', createdDaysAgo: 800, resolvedDaysAgo: 790 },
  { name: 'goes-dismissed', status: 'DISMISSED', createdDaysAgo: 731, resolvedDaysAgo: 731 },
  { name: 'open-new', status: 'NEW', createdDaysAgo: 900 },
  { name: 'open-in-progress', status: 'IN_PROGRESS', createdDaysAgo: 900 },
  // Received long ago, but closed (or reopened and closed again) within the last two years.
  { name: 'closed-recently', status: 'RESOLVED', createdDaysAgo: 900, resolvedDaysAgo: 100 },
  { name: 'young', status: 'DISMISSED', createdDaysAgo: 729, resolvedDaysAgo: 729 },
];

function rowOf(spec: ItemSpec) {
  return {
    status: spec.status,
    resolution: spec.name,
    resolvedAt: spec.resolvedDaysAgo === undefined ? null : daysAgo(spec.resolvedDaysAgo),
    createdAt: daysAgo(spec.createdDaysAgo),
    updatedAt: daysAgo(spec.resolvedDaysAgo ?? spec.createdDaysAgo),
  };
}

async function createGame(): Promise<string> {
  const slug = `inbox-${randomBytes(4).toString('hex')}`;
  const category = await database.client.category.create({ data: { slug, name: slug } });
  const game = await database.client.game.create({
    data: {
      gameKey: `g${randomBytes(5).toString('hex')}`,
      slug,
      title: 'Reported game',
      integrationMethod: 'EXTERNAL_URL',
      externalUrl: 'https://games.example.com/play',
      primaryCategoryId: category.id,
    },
  });
  return game.id;
}

describe('purge-old-inbox-items', () => {
  it('deletes closed messages and reports past two years with their history, keeps open and newer ones; a second run deletes nothing', async () => {
    const gameId = await createGame();
    for (const spec of ITEMS) {
      const message = await database.client.contactSubmission.create({
        data: {
          ...rowOf(spec),
          name: 'Visitor',
          email: 'visitor@example.com',
          subject: spec.name,
          message: 'Hello',
          inquiryType: 'general',
        },
      });
      await database.client.contactSubmissionEvent.create({
        data: { contactSubmissionId: message.id, kind: 'NOTE', message: 'Looked at it.' },
      });
      const report = await database.client.gameReport.create({
        data: { ...rowOf(spec), gameId, reason: 'NOT_LOADING' },
      });
      await database.client.gameReportEvent.create({
        data: { gameReportId: report.id, kind: 'NOTE', message: 'Looked at it.' },
      });
    }

    expect(await run()).toEqual({ contactMessages: 2, gameReports: 2 });
    expect(await run()).toEqual({ contactMessages: 0, gameReports: 0 });

    const kept = ['closed-recently', 'open-in-progress', 'open-new', 'young'];
    const messages = await database.client.contactSubmission.findMany({
      select: { resolution: true },
    });
    expect(messages.map((row) => row.resolution).sort()).toEqual(kept);
    const reports = await database.client.gameReport.findMany({ select: { resolution: true } });
    expect(reports.map((row) => row.resolution).sort()).toEqual(kept);
    // The deleted items' history went with them; the kept items keep theirs.
    expect(await database.client.contactSubmissionEvent.count()).toBe(kept.length);
    expect(await database.client.gameReportEvent.count()).toBe(kept.length);
    // The reported game is untouched.
    expect(await database.client.game.count({ where: { id: gameId } })).toBe(1);
  });
});
