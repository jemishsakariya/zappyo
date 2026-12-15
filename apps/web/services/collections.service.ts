import { PublicCollectionPageSchema, type PublicCollectionPage } from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { cachedRead, readItemBySlug } from './catalog-request';

/*
 * Read on the server and kept in the Next.js data cache under the tags of
 * kyp/frontend/routing-and-rendering.md section 2. The API's refresh job clears those tags when the data
 * changes; the time limits only heal a missed refresh.
 */

/**
 * One published collection with one page of its games in the admins' order
 * (`GET /v1/collections/{slug}`), or `null`.
 */
export function getCollectionPage(
  slug: string,
  page?: number,
): Promise<PublicCollectionPage | null> {
  return readItemBySlug(slug, (checked) =>
    cachedRead(
      `/v1/collections/${checked}`,
      PublicCollectionPageSchema,
      [cacheTags.collection(checked), cacheTags.games()],
      CACHE_LIFETIME_SECONDS.item,
      { page },
    ),
  );
}
