/** Which website cache tags a tag change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/**
 * Any tag change refreshes the tag list and the page of each tag named (old and new slug, a merge's source
 * and target), plus the page of each public game that shows it.
 */
export function tagsForTagChange(
  tagSlugs: readonly string[],
  gameSlugs: readonly string[] = [],
): CacheTag[] {
  return [
    ...new Set([
      cacheTags.tags(),
      ...tagSlugs.map(cacheTags.tag),
      ...gameSlugs.map(cacheTags.game),
    ]),
  ];
}
