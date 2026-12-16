import {
  dataOf,
  listOf,
  PublicTagPageSchema,
  PublicTagSchema,
  type PublicTagPage,
} from '@zappyo/validation';
import type { z } from 'zod';

import { CACHE_LIFETIME_SECONDS, cacheTags, type CacheTag } from '@/lib/cache-tags';

import { cachedRead, readItemBySlug } from './catalog-request';

/*
 * Read on the server and kept in the Next.js data cache under the tags of
 * kyp/frontend/routing-and-rendering.md section 2. The API's refresh job clears those tags when the data
 * changes; the time limits only heal a missed refresh.
 */

const TagListSchema = listOf(PublicTagSchema);

/** A page of tags. */
export type TagPage = z.infer<typeof TagListSchema>;

export type TagListFilter = {
  page?: number;
  pageSize?: number;
  /** Only the tags of this category's games, counted there (the category page's pills). */
  category?: string;
};

/** A page of visible tags, most used first (`GET /v1/tags`). */
export function listTags(filter: TagListFilter = {}): Promise<TagPage> {
  const tags: CacheTag[] = [cacheTags.tags()];
  if (filter.category !== undefined) {
    tags.push(cacheTags.category(filter.category));
  }
  return cachedRead('/v1/tags', TagListSchema, tags, CACHE_LIFETIME_SECONDS.list, {
    page: filter.page,
    pageSize: filter.pageSize,
    category: filter.category,
  });
}

/** One visible tag (`GET /v1/tags/{slug}`), or `null`. */
export async function getTag(slug: string): Promise<PublicTagPage | null> {
  const answer = await readItemBySlug(slug, (checked) =>
    cachedRead(
      `/v1/tags/${checked}`,
      dataOf(PublicTagPageSchema),
      // `seo`: an SEO settings save changes the page's final values (P4-BE-02).
      [cacheTags.tag(checked), cacheTags.seo()],
      CACHE_LIFETIME_SECONDS.item,
    ),
  );
  return answer?.data ?? null;
}
