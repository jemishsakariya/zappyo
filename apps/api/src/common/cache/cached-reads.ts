/**
 * The public reads the API keeps in Redis (kyp/backend/caching.md section 4, decision BE-0019): their names,
 * groups and time limits, and which website cache tags make each group stale. Every value is in a group, so
 * one counter makes all its keys stale at once (`Cache.invalidateGroups`).
 *
 * The cache invalidator calls `cachedReadGroupsFor(tags)` with the tags of every change, so a read is thrown
 * away by the same rule that refreshes the website page showing it.
 */
import type { CacheTag } from '@zappyo/validation';

export const CACHED_READS = {
  /** `GET /v1/homepage`: every visible section, resolved. */
  homepage: { name: 'homepage', group: 'homepage', ttlSeconds: 5 * 60 },
  /** The visible category tree with its counts (`GET /v1/categories` and the homepage). */
  categories: { name: 'categories', group: 'categories', ttlSeconds: 10 * 60 },
  /** The first page of each unfiltered game list, by order and page size. */
  gameLists: { name: 'games:list', group: 'games:list', ttlSeconds: 5 * 60 },
  /** Search suggestions, by a hash of the text. */
  suggestions: { name: 'search:suggest', group: 'search:suggest', ttlSeconds: 2 * 60 },
  /** The `player` settings group, read on every game list for the rating minimum (decision BE-0022). */
  playerSettings: { name: 'settings:player', group: 'settings', ttlSeconds: 10 * 60 },
  /** The `seo` settings group, read for every page's SEO values (P4-BE-02). */
  seoSettings: { name: 'settings:seo', group: 'seo', ttlSeconds: 10 * 60 },
  /** `GET /v1/seo/settings`: verification codes and the fixed pages' SEO values. */
  publicSeoSettings: { name: 'seo:public', group: 'seo', ttlSeconds: 10 * 60 },
  /** `GET /v1/seo/redirects/resolve`: the redirect from a path, or none, by a hash of the path (P4-BE-03). */
  redirects: { name: 'seo:redirect', group: 'seo', ttlSeconds: 10 * 60 },
  /** `GET /v1/navigation`: every visible menu with its links resolved (P4-BE-13). */
  navigation: { name: 'navigation', group: 'navigation', ttlSeconds: 10 * 60 },
} as const;

const GROUPS_BY_TAG = new Map<string, readonly string[]>([
  ['home', [CACHED_READS.homepage.group]],
  ['categories', [CACHED_READS.categories.group]],
  ['games', [CACHED_READS.gameLists.group, CACHED_READS.suggestions.group]],
  // The site name and tagline are part of every title, so a settings change makes the SEO values stale too.
  ['settings', [CACHED_READS.playerSettings.group, CACHED_READS.seoSettings.group]],
  ['seo', [CACHED_READS.seoSettings.group]],
  // Menus link to categories, pages and collections: their changes carry the `navigation` tag too.
  ['navigation', [CACHED_READS.navigation.group]],
]);

/** The cached-read groups behind these website tags, without duplicates. */
export function cachedReadGroupsFor(tags: readonly CacheTag[]): string[] {
  return [...new Set(tags.flatMap((tag) => GROUPS_BY_TAG.get(tag) ?? []))];
}
