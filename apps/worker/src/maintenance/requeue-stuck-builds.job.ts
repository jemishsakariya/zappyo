/**
 * `requeue-stuck-builds` (kyp/backend/jobs-and-worker.md, maintenance queue), every 5 minutes. A build is
 * saved as `QUEUED` before its `process-build` job is added; if adding the job failed, the build would
 * wait for ever. The API queues the job again for every build left `QUEUED` for more than 5 minutes, and
 * for every build left `SCANNING` or `PROCESSING` for 90 minutes (its job lost with Redis's data); the
 * job's stable id means a build that does have a job is not queued twice (decision BE-0010).
 */
import { REQUEUE_STUCK_BUILDS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const requeueStuckBuildsJob = defineJob(
  REQUEUE_STUCK_BUILDS,
  async (_payload, { internalApi, logger, signal }) => {
    const { requeued } = await internalApi.requeueStuckBuilds(signal);
    logger.info({ requeued: requeued.length }, 'stuck builds checked');
  },
);
