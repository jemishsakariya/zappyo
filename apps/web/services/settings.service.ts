import { dataOf, PublicSettingsSchema, type PublicSettings } from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';

const PublicSettingsResponseSchema = dataOf(PublicSettingsSchema);

/**
 * The public settings: site name, branding, default theme, maintenance mode. Cached on the server under
 * the `settings` tag.
 */
export async function getPublicSettings(): Promise<PublicSettings> {
  const response = await apiRequest('/v1/settings', {
    schema: PublicSettingsResponseSchema,
    cache: { tags: [cacheTags.settings()], revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
  });
  return response.data;
}
