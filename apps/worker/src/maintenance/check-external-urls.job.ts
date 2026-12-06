/**
 * `check-external-urls` (kyp/backend/jobs-and-worker.md, maintenance queue), daily at 05:00 UTC. The API
 * queues one `check-external-url` job per published external game (decision BE-0010); the date in each
 * job's id makes a second run on the same day add nothing.
 */
import { CHECK_EXTERNAL_URLS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const checkExternalUrlsJob = defineJob(
  CHECK_EXTERNAL_URLS,
  async (_payload, { internalApi, logger, signal }) => {
    const { queued } = await internalApi.queueExternalChecks(signal);
    logger.info({ queued }, 'external game URL checks queued');
  },
);
