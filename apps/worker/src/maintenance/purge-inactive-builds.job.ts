/**
 * `purge-inactive-builds` (kyp/backend/jobs-and-worker.md, maintenance queue), daily at 03:30 UTC. The API
 * picks the inactive builds beyond the retention settings, marks their files deleted with the same rules
 * as the admin's delete, and queues `delete-build-files` for each (decision BE-0010).
 */
import { PURGE_INACTIVE_BUILDS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const purgeInactiveBuildsJob = defineJob(
  PURGE_INACTIVE_BUILDS,
  async (_payload, { internalApi, logger, signal }) => {
    const { deleted } = await internalApi.purgeInactiveBuilds(signal);
    logger.info({ deleted: deleted.length }, 'inactive builds purged');
  },
);
