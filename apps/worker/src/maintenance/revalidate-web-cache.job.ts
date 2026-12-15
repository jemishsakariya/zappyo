/**
 * `revalidate-web-cache` (kyp/backend/caching.md section 7, maintenance queue): the API adds it after an
 * admin change; it asks the website to refresh the tags, `REVALIDATE_MAX_TAGS` per call.
 *
 * Retried with backoff while the website cannot be reached (`WebsiteUnavailableError`); after the last
 * attempt the worker logs the failure at `error`. A refusal (`WebsiteRefusedError`: wrong secret or an
 * unknown tag) is not retried. Refreshing a tag twice is harmless, so a retry sends every part again.
 *
 * Without `WEB_INTERNAL_URL` (development without the website) the job only logs a warning: the website's
 * own time limit on each cached call refreshes the pages.
 */
import { REVALIDATE_MAX_TAGS, REVALIDATE_WEB_CACHE } from '@zappyo/validation';
import { UnrecoverableError } from 'bullmq';
import type { z } from 'zod';

import { defineJob, type JobContext } from '../common/define-job.js';
import { WebsiteRefusedError } from '../common/website.js';

/** The job's work, apart from its spec, so tests can run it with shorter retries. */
export async function revalidateWebCache(
  { tags }: z.infer<typeof REVALIDATE_WEB_CACHE.payload>,
  { website, logger, signal }: JobContext,
): Promise<void> {
  if (website === null) {
    logger.warn({ tags: tags.length }, 'website refresh skipped: WEB_INTERNAL_URL is not set');
    return;
  }
  const unique = [...new Set(tags)];
  let refreshed = 0;
  for (let start = 0; start < unique.length; start += REVALIDATE_MAX_TAGS) {
    try {
      const answer = await website.revalidate(
        unique.slice(start, start + REVALIDATE_MAX_TAGS),
        signal,
      );
      refreshed += answer.refreshed.length;
    } catch (error) {
      if (error instanceof WebsiteRefusedError) {
        logger.error({ err: error }, 'the website refused the cache refresh; not retried');
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }
  }
  logger.info({ refreshed }, 'website cache refreshed');
}

export const revalidateWebCacheJob = defineJob(REVALIDATE_WEB_CACHE, revalidateWebCache);
