import {
  dataOf,
  RobotsRulesSchema,
  SitemapIndexSchema,
  SitemapPageSchema,
  type CacheTag,
  type RobotsRules,
  type SitemapIndex,
  type SitemapPage,
  type SitemapType,
} from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';

/**
 * The tags of one sitemap file: the list tag of the items it lists, and `seo`, because the SEO settings
 * decide which items are indexable and which sections are in the sitemap. There is no `sitemap` tag.
 */
const TAGS_OF_TYPE: Readonly<Record<SitemapType, readonly CacheTag[]>> = {
  static: [cacheTags.seo()],
  games: [cacheTags.games(), cacheTags.seo()],
  categories: [cacheTags.categories(), cacheTags.seo()],
  tags: [cacheTags.tags(), cacheTags.seo()],
  collections: [cacheTags.collections(), cacheTags.seo()],
  pages: [cacheTags.pages(), cacheTags.seo()],
  blog: [cacheTags.blog(), cacheTags.seo()],
};

export function sitemapTagsOf(type: SitemapType): readonly CacheTag[] {
  return TAGS_OF_TYPE[type];
}

const SitemapIndexResponseSchema = dataOf(SitemapIndexSchema);
const RobotsRulesResponseSchema = dataOf(RobotsRulesSchema);

/** `GET /v1/seo/sitemap`: each type's URL count and file count. Refreshed by any listed item's change. */
export async function getSitemapIndex(): Promise<SitemapIndex> {
  const tags = [...new Set(Object.values(TAGS_OF_TYPE).flat())];
  const response = await apiRequest('/v1/seo/sitemap', {
    schema: SitemapIndexResponseSchema,
    cache: { tags, revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
  });
  return response.data;
}

/** `GET /v1/seo/sitemap/{type}?page=`: one file's paths, change times and game images. */
export function getSitemapPage(type: SitemapType, page: number): Promise<SitemapPage> {
  return apiRequest(`/v1/seo/sitemap/${type}`, {
    query: { page },
    schema: SitemapPageSchema,
    cache: { tags: [...sitemapTagsOf(type)], revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
  });
}

/** `GET /v1/seo/robots`: the `Disallow` paths and the sitemap index path. */
export async function getRobotsRules(): Promise<RobotsRules> {
  const response = await apiRequest('/v1/seo/robots', {
    schema: RobotsRulesResponseSchema,
    cache: { tags: [cacheTags.seo()], revalidateSeconds: CACHE_LIFETIME_SECONDS.list },
  });
  return response.data;
}
