/**
 * `purge-soft-deleted` (kyp/backend/jobs-and-worker.md, maintenance queue), daily at 03:45 UTC. Games stay in
 * the bin for `GAME_BIN_RETENTION_DAYS`; then the API deletes them forever with the admin's own rules
 * (`deleteForever`, decision BE-0012): the row goes with its builds and links, and `delete-game-files`
 * removes the files. A game with a build or upload still running is skipped until the next run. Running it
 * twice is harmless: a game already deleted is no longer in the bin.
 *
 * Only the bin is purged: other soft-deleted rows have no bin and stay as the record of what was deleted
 * (decision BE-0031).
 */
import { PURGE_SOFT_DELETED } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const purgeSoftDeletedJob = defineJob(
  PURGE_SOFT_DELETED,
  async (_payload, { internalApi, logger, signal }) => {
    const { deleted, skipped } = await internalApi.purgeBinnedGames(signal);
    logger.info(
      { deleted: deleted.length, skipped: skipped.length, skippedGameIds: skipped },
      'games past the bin retention deleted forever',
    );
  },
);
