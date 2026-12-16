/**
 * `publish-scheduled-content` (kyp/backend/jobs-and-worker.md, maintenance queue), every minute. The API
 * publishes the scheduled games, CMS pages and blog posts whose time has come, with the same service functions,
 * rules and audit entries as the publish buttons; a game that is no longer ready goes back to `DRAFT` there
 * (decision BE-0010, P4-BE-09). This job only asks at the right time, and logs what changed. The three asks
 * are independent: each is made even when another fails, and then the job fails to be retried. The next
 * minute's run catches up anyway, and a second run publishes nothing twice.
 */
import { PUBLISH_SCHEDULED_CONTENT } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const publishScheduledContentJob = defineJob(
  PUBLISH_SCHEDULED_CONTENT,
  async (_payload, { internalApi, logger, signal }) => {
    const [games, pages, posts] = await Promise.allSettled([
      internalApi.publishScheduled(signal),
      internalApi.publishScheduledPages(signal),
      internalApi.publishScheduledPosts(signal),
    ]);
    if (
      games.status === 'fulfilled' &&
      (games.value.published.length > 0 || games.value.skipped.length > 0)
    ) {
      logger.info(games.value, 'scheduled games handled');
    }
    if (pages.status === 'fulfilled' && pages.value.published.length > 0) {
      logger.info(pages.value, 'scheduled pages published');
    }
    if (posts.status === 'fulfilled' && posts.value.published.length > 0) {
      logger.info(posts.value, 'scheduled posts published');
    }
    for (const outcome of [games, pages, posts]) {
      if (outcome.status === 'rejected') {
        throw outcome.reason;
      }
    }
  },
);
