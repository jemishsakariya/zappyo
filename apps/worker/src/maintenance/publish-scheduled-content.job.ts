/**
 * `publish-scheduled-content` (kyp/backend/jobs-and-worker.md, maintenance queue), every minute. The API
 * publishes the scheduled games whose time has come, with the same service function, rules and audit
 * entries as the publish button; a game that is no longer ready goes back to `DRAFT` there (decision
 * BE-0010). This job only asks at the right time, and logs what changed. A failed call is retried, and
 * the next minute's run catches up anyway.
 */
import { PUBLISH_SCHEDULED_CONTENT } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const publishScheduledContentJob = defineJob(
  PUBLISH_SCHEDULED_CONTENT,
  async (_payload, { internalApi, logger, signal }) => {
    const { published, skipped } = await internalApi.publishScheduled(signal);
    if (published.length > 0 || skipped.length > 0) {
      logger.info({ published, skipped }, 'scheduled games handled');
    }
  },
);
