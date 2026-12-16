/** Which website cache tags a category change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/**
 * Any category change refreshes the category list, the menus, the homepage and every game list (cards
 * show the primary category), plus the page of each category named (old and new slug, a merge's source
 * and target, and the categories under it when its name, slug, visibility or place changed: their
 * breadcrumb shows it) and the page of each public game that names it. A change that moved a public address (a new
 * slug, a merge, a delete into another category) also refreshes `seo`: the redirects and the sitemap.
 */
export function tagsForCategoryChange(
  categorySlugs: readonly string[],
  gameSlugs: readonly string[] = [],
  { pathMoved = false }: { pathMoved?: boolean } = {},
): CacheTag[] {
  return [
    ...new Set([
      cacheTags.categories(),
      cacheTags.navigation(),
      cacheTags.home(),
      cacheTags.games(),
      ...categorySlugs.map(cacheTags.category),
      ...gameSlugs.map(cacheTags.game),
      ...(pathMoved ? [cacheTags.seo()] : []),
    ]),
  ];
}
