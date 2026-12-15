import { PublicHomepageSchema, type PublicHomepageSection } from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { cachedRead } from './catalog-request';

/*
 * Read on the server and kept in the Next.js data cache under the tags of
 * kyp/frontend/routing-and-rendering.md section 2. The API's refresh job clears those tags when the data
 * changes; the time limits only heal a missed refresh.
 */

/** The homepage's visible sections in order (`GET /v1/homepage`). */
export async function getHomepage(): Promise<PublicHomepageSection[]> {
  const homepage = await cachedRead(
    '/v1/homepage',
    PublicHomepageSchema,
    [cacheTags.home()],
    CACHE_LIFETIME_SECONDS.list,
  );
  return homepage.data;
}
