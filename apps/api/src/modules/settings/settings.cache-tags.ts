/** Which website cache tags a settings change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/**
 * Any saved group: the public settings are built from several groups, and the website caches them under
 * one tag. The `player` group also sets when game tiles show a rating (decision BE-0022), so it refreshes
 * the game lists and the homepage too.
 */
export function tagsForSettingsChange(group: string): CacheTag[] {
  return group === 'player'
    ? [cacheTags.settings(), cacheTags.games(), cacheTags.home()]
    : [cacheTags.settings()];
}
