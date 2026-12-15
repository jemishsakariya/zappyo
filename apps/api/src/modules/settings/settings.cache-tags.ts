/** Which website cache tags a settings change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/**
 * Any saved group: the public settings are built from several groups, and the website caches them under
 * one tag.
 */
export function tagsForSettingsChange(): CacheTag[] {
  return [cacheTags.settings()];
}
