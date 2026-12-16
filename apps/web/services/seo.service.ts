import { dataOf, PublicSeoSettingsSchema, type PublicSeoSettings } from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';

const PublicSeoSettingsResponseSchema = dataOf(PublicSeoSettingsSchema);

/**
 * `GET /v1/seo/settings`: the canonical origin, the verification values, the default social image and the
 * final SEO values of the fixed pages. Cached under `seo`, which an SEO settings save refreshes.
 */
export async function getSeoSettings(): Promise<PublicSeoSettings> {
  const response = await apiRequest('/v1/seo/settings', {
    schema: PublicSeoSettingsResponseSchema,
    cache: { tags: [cacheTags.seo()], revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
  });
  return response.data;
}
