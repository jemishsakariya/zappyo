import {
  dataOf,
  PublicCategorySchema,
  PublicCategoryTreeSchema,
  type PublicCategory,
  type PublicCategoryListItem,
} from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { cachedRead, readItemBySlug } from './catalog-request';

/*
 * Read on the server and kept in the Next.js data cache under the tags of
 * kyp/frontend/routing-and-rendering.md section 2. The API's refresh job clears those tags when the data
 * changes; the time limits only heal a missed refresh.
 */

/** Every visible category in tree order (`GET /v1/categories`): the sidebar and the category cards. */
export async function listCategories(): Promise<PublicCategoryListItem[]> {
  const tree = await cachedRead(
    '/v1/categories',
    PublicCategoryTreeSchema,
    [cacheTags.categories()],
    CACHE_LIFETIME_SECONDS.list,
  );
  return tree.data;
}

/** One visible category (`GET /v1/categories/{slug}`), or `null`. */
export async function getCategory(slug: string): Promise<PublicCategory | null> {
  const answer = await readItemBySlug(slug, (checked) =>
    cachedRead(
      `/v1/categories/${checked}`,
      dataOf(PublicCategorySchema),
      // `seo`: an SEO settings save changes the page's final values (P4-BE-02).
      [cacheTags.category(checked), cacheTags.seo()],
      CACHE_LIFETIME_SECONDS.item,
    ),
  );
  return answer?.data ?? null;
}
