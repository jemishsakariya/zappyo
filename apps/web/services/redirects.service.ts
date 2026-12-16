import { dataOf, RedirectResolutionSchema, type RedirectResolution } from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';
import { ApiValidationError } from './api-errors';

const RedirectResolutionResponseSchema = dataOf(RedirectResolutionSchema);

/**
 * `GET /v1/seo/redirects/resolve?path=`: where an old path of this site goes now, or `null`. Asked only for
 * a page the website cannot find. Cached under `seo`, which a redirect change and a slug change refresh; the
 * API counts a hit only when it is asked, so the cache also keeps the hit counts honest about crawler load.
 * A path the API refuses as a path (characters an address cannot hold) has no redirect.
 */
export async function resolveRedirect(path: string): Promise<RedirectResolution> {
  try {
    const response = await apiRequest('/v1/seo/redirects/resolve', {
      schema: RedirectResolutionResponseSchema,
      query: { path },
      cache: { tags: [cacheTags.seo()], revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
    });
    return response.data;
  } catch (error) {
    if (error instanceof ApiValidationError) {
      return null;
    }
    throw error;
  }
}
