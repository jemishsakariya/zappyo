/**
 * Which website cache tags a navigation change refreshes (kyp/backend/caching.md section 6): every menu is in
 * the one `navigation` answer, so any menu or item change refreshes `navigation` (and, through it, the API's
 * cached copy). Categories, pages and collections a menu links to add the same tag in their own rules.
 */
import { cacheTags, type CacheTag } from '@zappyo/validation';

export function tagsForNavigationChange(): CacheTag[] {
  return [cacheTags.navigation()];
}
