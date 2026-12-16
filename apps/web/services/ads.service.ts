import { dataOf, PublicAdsConfigSchema, type PublicAdsConfig } from '@zappyo/validation';
import { z } from 'zod';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';
import { ApiNotFoundError } from './api-errors';
import { cachedRead } from './catalog-request';

/*
 * The site's advertising data (kyp/frontend/ads-and-consent.md sections 2 and 9). Both reads are cached
 * under the `ads` tag, which every ad change refreshes, the emergency switch included (the API's
 * `tagsForSettingsChange('ads')` and `tagsForAdsChange`): once the website's cache is refreshed, the next
 * page draws no ad.
 */

/** `GET /v1/ads/config`: the whole site's ad configuration (decision 0027 point 5). */
export async function getAdsConfig(): Promise<PublicAdsConfig> {
  const response = await cachedRead(
    '/v1/ads/config',
    dataOf(PublicAdsConfigSchema),
    [cacheTags.ads()],
    CACHE_LIFETIME_SECONDS.list,
  );
  return response.data;
}

/** `GET /v1/ads/ads-txt`: the saved `ads.txt`, or `null` while none is saved (the API answers `404`). */
export async function getAdsTxt(): Promise<string | null> {
  try {
    return await apiRequest('/v1/ads/ads-txt', {
      schema: z.string(),
      responseType: 'text',
      cache: { tags: [cacheTags.ads()], revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
    });
  } catch (error) {
    if (error instanceof ApiNotFoundError) {
      return null;
    }
    throw error;
  }
}
