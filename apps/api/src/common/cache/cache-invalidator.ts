/**
 * The one function services call after a change the public can see (kyp/backend/caching.md section 7):
 * `cacheInvalidator.invalidate(tags, context)`. It runs after the transaction has committed, so a change
 * that rolls back refreshes nothing. It:
 *
 * 1. drops the tags the website would not know (a bug, logged at `error`) and the duplicates;
 * 2. clears the API's own cached reads behind those tags (`clearCachedReads`, P3-BE-08);
 * 3. queues one `revalidate-web-cache` job with the tags (a second one past `REVALIDATE_JOB_MAX_TAGS`);
 *    the worker calls the website.
 *
 * It never throws: the change has already been saved. When the job cannot be queued the failure is logged at
 * `error`, and the website's own time limit on each cached call heals the page.
 *
 * `combine(work)` holds every `invalidate` made while `work` runs (in the same async flow) and sends them
 * together once it ends, as one job: bulk actions call the one-game service methods one game at a time and
 * still queue a single refresh. Tags of the games that failed are never added, because their service call
 * threw before it reached `invalidate`.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import {
  isKnownCacheTag,
  REVALIDATE_JOB_MAX_TAGS,
  REVALIDATE_WEB_CACHE,
  type CacheTag,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { JobProducer } from '../queues/job-producer.js';

export interface CacheRefreshContext {
  requestId: string | null;
}

export interface CacheInvalidator {
  /** Call after the commit. Refreshes the tags; an empty list does nothing. Never throws. */
  invalidate(tags: Iterable<string>, context: CacheRefreshContext): Promise<void>;
  /** Runs `work`; every `invalidate` inside it is sent once, together, when `work` ends (even if it throws). */
  combine<Result>(work: () => Promise<Result>, context: CacheRefreshContext): Promise<Result>;
}

export interface CacheInvalidatorDependencies {
  jobs: Pick<JobProducer, 'enqueue'>;
  logger: Logger;
  /** Clears the API's own Redis reads behind these tags. Must not throw. */
  clearCachedReads?: (tags: readonly CacheTag[]) => Promise<void>;
}

export function createCacheInvalidator({
  jobs,
  logger,
  clearCachedReads,
}: CacheInvalidatorDependencies): CacheInvalidator {
  /** The tags held by the `combine` call the current code runs in, if any. */
  const held = new AsyncLocalStorage<Set<string>>();

  function knownTagsOf(tags: Iterable<string>): CacheTag[] {
    const unique = [...new Set(tags)];
    const unknown = unique.filter((tag) => !isKnownCacheTag(tag));
    if (unknown.length > 0) {
      logger.error({ unknown }, 'cache tags the website does not know were left out');
    }
    return unique.filter(isKnownCacheTag);
  }

  async function send(tags: Iterable<string>, context: CacheRefreshContext): Promise<void> {
    const known = knownTagsOf(tags);
    if (known.length === 0) {
      return;
    }
    await clearCachedReads?.(known);
    // One job holds up to REVALIDATE_JOB_MAX_TAGS; only a huge bulk action needs a second one.
    for (let start = 0; start < known.length; start += REVALIDATE_JOB_MAX_TAGS) {
      const chunk = known.slice(start, start + REVALIDATE_JOB_MAX_TAGS);
      try {
        await jobs.enqueue(REVALIDATE_WEB_CACHE, { tags: chunk }, { requestId: context.requestId });
      } catch (error) {
        logger.error(
          { err: error, tags: chunk.length },
          'revalidate-web-cache could not be queued; the website catches up at its cache time limit',
        );
      }
    }
  }

  return {
    async invalidate(tags, context) {
      const batch = held.getStore();
      if (batch !== undefined) {
        for (const tag of tags) {
          batch.add(tag);
        }
        return;
      }
      await send(tags, context);
    },

    async combine(work, context) {
      const outer = held.getStore();
      if (outer !== undefined) {
        // Already inside a combine: the outer one sends.
        return work();
      }
      const batch = new Set<string>();
      try {
        return await held.run(batch, work);
      } finally {
        await send(batch, context);
      }
    },
  };
}
