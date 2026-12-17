/**
 * `POST /internal/analytics/refresh-rankings` (P7-BE-06, decision 0030 section 4): after `compute-trending`
 * stored new scores and badges, or the final rollup added a day's plays, the worker asks the API to clear its
 * cached game lists and homepage and to refresh the website. The worker never clears the API's caches itself.
 *
 * Not public API: outside `/v1/`, hidden from the OpenAPI document, and answered only for a caller that sends
 * `API_INTERNAL_SECRET`.
 */
import { cacheTags, INTERNAL_REFRESH_GAME_RANKINGS_PATH } from '@zappyo/validation';

import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { isInternalCaller } from '../../common/http/internal-caller.js';

/** Every list of games and the homepage show scores, badges and play counts. */
export const RANKING_CACHE_TAGS = [cacheTags.games(), cacheTags.home()];

export function registerRankingsInternalRoutes(
  app: ZappyoApp,
  {
    cacheInvalidator,
    internalSecret,
  }: { cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>; internalSecret: string },
): void {
  app.post(INTERNAL_REFRESH_GAME_RANKINGS_PATH, {
    schema: { hide: true },
    handler: async (request, reply) => {
      if (!isInternalCaller(request, internalSecret)) {
        throw new ForbiddenError('FORBIDDEN', 'This route is for Zappyo services only.');
      }
      await cacheInvalidator.invalidate(RANKING_CACHE_TAGS, { requestId: request.id });
      return reply.header('cache-control', 'no-store').send({ data: { tags: RANKING_CACHE_TAGS } });
    },
  });
}
