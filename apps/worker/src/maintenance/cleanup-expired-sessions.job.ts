/**
 * `cleanup-expired-sessions` (kyp/backend/jobs-and-worker.md, maintenance queue): deletes admin sessions
 * that ended or expired, and sign-in tokens that were used or expired, more than 30 days ago. Rows are
 * deleted in bounded batches; a run that finds more leaves the rest for the next run. Running it twice is
 * harmless.
 */
import { CLEANUP_EXPIRED_SESSIONS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const BATCH_SIZE = 1_000;
const MAX_BATCHES = 20;

export const cleanupExpiredSessionsJob = defineJob(
  CLEANUP_EXPIRED_SESSIONS,
  async (_payload, { database, now, logger, signal }) => {
    const cutoff = new Date(now().getTime() - RETENTION_MS);
    let sessions = 0;
    let tokens = 0;

    for (let batch = 0; batch < MAX_BATCHES && !signal.aborted; batch += 1) {
      const old = await database.adminSession.findMany({
        where: { OR: [{ revokedAt: { lt: cutoff } }, { expiresAt: { lt: cutoff } }] },
        select: { id: true },
        take: BATCH_SIZE,
      });
      if (old.length === 0) {
        break;
      }
      const { count } = await database.adminSession.deleteMany({
        where: { id: { in: old.map((row) => row.id) } },
      });
      sessions += count;
    }

    for (let batch = 0; batch < MAX_BATCHES && !signal.aborted; batch += 1) {
      const old = await database.adminAuthToken.findMany({
        where: { OR: [{ usedAt: { lt: cutoff } }, { expiresAt: { lt: cutoff } }] },
        select: { id: true },
        take: BATCH_SIZE,
      });
      if (old.length === 0) {
        break;
      }
      const { count } = await database.adminAuthToken.deleteMany({
        where: { id: { in: old.map((row) => row.id) } },
      });
      tokens += count;
    }

    logger.info({ sessions, tokens }, 'old sessions and tokens deleted');
  },
);
