/**
 * `cleanup-expired-sessions` (kyp/backend/jobs-and-worker.md, maintenance queue; database-design.md
 * section 14): deletes the admin and player sessions that ended or expired, and the admin, player and
 * developer (submission) tokens that were used or expired, more than 30 days ago. A session or token still
 * in use is never touched. Rows are deleted in bounded batches; a run that finds more leaves the rest for
 * the next run. Running it twice is harmless.
 */
import { CLEANUP_EXPIRED_SESSIONS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

/** One period for every kind (BE-0031, BE-0033): a security record an admin should not shorten. */
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const BATCH_SIZE = 1_000;
const MAX_BATCHES = 20;

/** Finds up to `take` ids of old rows of one table, and deletes rows by id. */
interface OldRows {
  find(take: number): Promise<{ id: string }[]>;
  delete(ids: string[]): Promise<{ count: number }>;
}

/** Deletes old rows in batches until none is left, the batch limit is reached or the worker stops. */
async function deleteInBatches(rows: OldRows, signal: AbortSignal): Promise<number> {
  let deleted = 0;
  for (let batch = 0; batch < MAX_BATCHES && !signal.aborted; batch += 1) {
    const old = await rows.find(BATCH_SIZE);
    if (old.length === 0) {
      break;
    }
    const { count } = await rows.delete(old.map((row) => row.id));
    deleted += count;
  }
  return deleted;
}

export const cleanupExpiredSessionsJob = defineJob(
  CLEANUP_EXPIRED_SESSIONS,
  async (_payload, { database, now, logger, signal }) => {
    const cutoff = new Date(now().getTime() - RETENTION_MS);
    const endedSession = { OR: [{ revokedAt: { lt: cutoff } }, { expiresAt: { lt: cutoff } }] };
    const finishedToken = { OR: [{ usedAt: { lt: cutoff } }, { expiresAt: { lt: cutoff } }] };
    const select = { id: true } as const;

    const sessions = await deleteInBatches(
      {
        find: (take) => database.adminSession.findMany({ where: endedSession, select, take }),
        delete: (ids) => database.adminSession.deleteMany({ where: { id: { in: ids } } }),
      },
      signal,
    );
    const tokens = await deleteInBatches(
      {
        find: (take) => database.adminAuthToken.findMany({ where: finishedToken, select, take }),
        delete: (ids) => database.adminAuthToken.deleteMany({ where: { id: { in: ids } } }),
      },
      signal,
    );
    const playerSessions = await deleteInBatches(
      {
        find: (take) => database.playerSession.findMany({ where: endedSession, select, take }),
        delete: (ids) => database.playerSession.deleteMany({ where: { id: { in: ids } } }),
      },
      signal,
    );
    const playerTokens = await deleteInBatches(
      {
        find: (take) => database.playerAuthToken.findMany({ where: finishedToken, select, take }),
        delete: (ids) => database.playerAuthToken.deleteMany({ where: { id: { in: ids } } }),
      },
      signal,
    );
    const submissionTokens = await deleteInBatches(
      {
        find: (take) => database.submissionToken.findMany({ where: finishedToken, select, take }),
        delete: (ids) => database.submissionToken.deleteMany({ where: { id: { in: ids } } }),
      },
      signal,
    );

    logger.info(
      { sessions, tokens, playerSessions, playerTokens, submissionTokens },
      'old sessions and tokens deleted',
    );
  },
);
