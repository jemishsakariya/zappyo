/**
 * `check-external-url` (kyp/backend/jobs-and-worker.md, game-processing queue), queued by the daily
 * `check-external-urls`. The API checks the game's saved URL with the same rules as the admin's save
 * (kyp/backend/game-pipeline.md section 12) and stores the result; a failing game stays published. The API
 * answers `null` for a game it did not check (no longer external, no URL, in the bin, or the URL changed
 * during the check).
 */
import { CHECK_EXTERNAL_URL } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const checkExternalUrlJob = defineJob(
  CHECK_EXTERNAL_URL,
  async ({ gameId }, { internalApi, logger, signal }) => {
    const { externalCheckStatus } = await internalApi.checkExternalUrl(gameId, signal);
    if (externalCheckStatus === null) {
      logger.info({ gameId }, 'external game URL not checked');
      return;
    }
    const log =
      externalCheckStatus === 'VALID' ? logger.info.bind(logger) : logger.warn.bind(logger);
    log({ gameId, externalCheckStatus }, 'external game URL checked');
  },
);
