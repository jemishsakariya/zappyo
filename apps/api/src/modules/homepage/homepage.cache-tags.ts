/** Which website cache tags a homepage change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/** Any change to a section, its order or its games: the homepage alone. */
export function tagsForHomepageChange(): CacheTag[] {
  return [cacheTags.home()];
}
