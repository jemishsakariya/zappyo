/** Which website cache tags a category change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/**
 * Any category change refreshes the category list, the menus, the homepage and every game list (cards
 * show the primary category), plus the page of each category named (old and new slug, a merge's source
 * and target) and the page of each public game that names it.
 */
export function tagsForCategoryChange(
  categorySlugs: readonly string[],
  gameSlugs: readonly string[] = [],
): CacheTag[] {
  return [
    ...new Set([
      cacheTags.categories(),
      cacheTags.navigation(),
      cacheTags.home(),
      cacheTags.games(),
      ...categorySlugs.map(cacheTags.category),
      ...gameSlugs.map(cacheTags.game),
    ]),
  ];
}
