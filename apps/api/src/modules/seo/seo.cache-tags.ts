/**
 * Which website cache tags saving one item's SEO fields refreshes (kyp/backend/caching.md section 6).
 *
 * - The item's own page shows the values, so its tag is refreshed while the public can see it. A game's page
 *   tag comes from `runGameChange`, which knows whether the game is public.
 * - A changed index switch also changes the item's list (categories, tags and collections show the flag) and
 *   the sitemap (`seo`).
 * - A fixed page's values come with `GET /v1/seo/settings`, cached under `seo`.
 */
import { cacheTags, type CacheTag, type SeoEntityType } from '@zappyo/validation';

export interface SeoSaveFacts {
  entityType: SeoEntityType;
  /** `null` for fixed pages. */
  slug: string | null;
  isPublished: boolean;
  indexChanged: boolean;
}

export function tagsForSeoSave({
  entityType,
  slug,
  isPublished,
  indexChanged,
}: SeoSaveFacts): CacheTag[] {
  if (entityType === 'STATIC_ROUTE') {
    return [cacheTags.seo()];
  }
  const sitemap = indexChanged ? [cacheTags.seo()] : [];
  if (entityType === 'GAME' || slug === null || !isPublished) {
    return sitemap;
  }
  switch (entityType) {
    case 'CATEGORY':
      return [
        cacheTags.category(slug),
        ...(indexChanged ? [cacheTags.categories()] : []),
        ...sitemap,
      ];
    case 'TAG':
      return [cacheTags.tag(slug), ...(indexChanged ? [cacheTags.tags()] : []), ...sitemap];
    case 'COLLECTION':
      return [
        cacheTags.collection(slug),
        ...(indexChanged ? [cacheTags.collections()] : []),
        ...sitemap,
      ];
    case 'CONTENT_PAGE':
      return [cacheTags.page(slug), ...sitemap];
    case 'BLOG_POST':
      return [cacheTags.blogPost(slug), ...sitemap];
  }
}

/**
 * Any redirect change refreshes `seo`: the website asks `GET /v1/seo/redirects/match` on a missing address and
 * caches the answer under that tag, and the API's own redirect lookups sit in the `seo` Redis group.
 */
export function tagsForRedirectChange(): CacheTag[] {
  return [cacheTags.seo()];
}
