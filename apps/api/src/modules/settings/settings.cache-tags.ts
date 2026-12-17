/** Which website cache tags a settings change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/**
 * Any saved group: the public settings are built from several groups, and the website caches them under
 * one tag. The `player` group also sets when game tiles show a rating (decision BE-0022), so it refreshes
 * the game lists and the homepage too (the game page carries `settings` itself, P4-FE-14). The `seo` group
 * shapes every page's head values, which the website caches under `seo` (P4-BE-02); so does the `general`
 * group, whose site name and tagline fill the title templates and the last-resort description (P4-FE-14).
 * The `ads` and `consent` groups shape the public ad configuration (`ads`) and the `adSources` of the public
 * settings, which the website's content security policy reads (P5-BE-12). The `games` group holds the player
 * defaults every game without its own runtime configuration plays with (P7-BE-10), so it refreshes the game
 * pages (`games`) too.
 */
export function tagsForSettingsChange(group: string): CacheTag[] {
  switch (group) {
    case 'player':
      return [cacheTags.settings(), cacheTags.games(), cacheTags.home()];
    case 'general':
    case 'seo':
      return [cacheTags.settings(), cacheTags.seo()];
    case 'ads':
    case 'consent':
      return [cacheTags.settings(), cacheTags.ads()];
    case 'games':
      return [cacheTags.settings(), cacheTags.games()];
    default:
      return [cacheTags.settings()];
  }
}
