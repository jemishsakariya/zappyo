/**
 * `purge-old-inbox-items` (P7-BE-12, kyp/backend/database-design.md section 14): deletes the contact messages
 * and game reports kept for `INBOX_RETENTION_DAYS` (2 years). An item goes only when it is closed
 * (`RESOLVED` or `DISMISSED`), was received before the cut-off and was closed before it too, so an item
 * reopened or closed late keeps its full period. An open item is never deleted, however old. Its history
 * rows go with it (`ON DELETE CASCADE`; the append-only trigger refuses updates only).
 *
 * A plain delete with no rule of the API's own, so it runs in the worker (BE-0031, BE-0034). Rows are
 * deleted in bounded batches; a run that finds more leaves the rest for the next run. Running it twice is
 * harmless.
 */
import { INBOX_RETENTION_DAYS, PURGE_OLD_INBOX_ITEMS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 500;
const MAX_BATCHES = 20;
const CLOSED_STATUSES = ['RESOLVED', 'DISMISSED'] as const;

/** Finds up to `take` ids of items past the retention, and deletes items by id. */
interface OldItems {
  find(take: number): Promise<{ id: string }[]>;
  delete(ids: string[]): Promise<{ count: number }>;
}

async function deleteInBatches(items: OldItems, signal: AbortSignal): Promise<number> {
  let deleted = 0;
  for (let batch = 0; batch < MAX_BATCHES && !signal.aborted; batch += 1) {
    const old = await items.find(BATCH_SIZE);
    if (old.length === 0) {
      break;
    }
    const { count } = await items.delete(old.map((item) => item.id));
    deleted += count;
  }
  return deleted;
}

export const purgeOldInboxItemsJob = defineJob(
  PURGE_OLD_INBOX_ITEMS,
  async (_payload, { database, now, logger, signal }) => {
    const cutoff = new Date(now().getTime() - INBOX_RETENTION_DAYS * DAY_MS);
    // Closed, received before the cut-off, and closed before it (an item closed before `resolvedAt` was
    // recorded counts from its last change).
    const pastRetention = {
      status: { in: [...CLOSED_STATUSES] },
      createdAt: { lt: cutoff },
      OR: [{ resolvedAt: { lt: cutoff } }, { resolvedAt: null, updatedAt: { lt: cutoff } }],
    };
    // The delete checks the rule again, so an item reopened between the two statements stays.
    const contactMessages = await deleteInBatches(
      {
        find: (take) =>
          database.contactSubmission.findMany({
            where: pastRetention,
            select: { id: true },
            orderBy: { createdAt: 'asc' },
            take,
          }),
        delete: (ids) =>
          database.contactSubmission.deleteMany({ where: { id: { in: ids }, ...pastRetention } }),
      },
      signal,
    );
    const gameReports = await deleteInBatches(
      {
        find: (take) =>
          database.gameReport.findMany({
            where: pastRetention,
            select: { id: true },
            orderBy: { createdAt: 'asc' },
            take,
          }),
        delete: (ids) =>
          database.gameReport.deleteMany({ where: { id: { in: ids }, ...pastRetention } }),
      },
      signal,
    );
    logger.info({ contactMessages, gameReports }, 'old closed inbox items deleted');
  },
);
