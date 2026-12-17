import { describe, expect, it } from 'vitest';

import { CACHED_READS, cachedReadGroupsFor } from './cached-reads.js';

describe('cachedReadGroupsFor', () => {
  it('maps the website tags to the cached reads that show the same data', () => {
    expect(cachedReadGroupsFor(['home'])).toEqual([CACHED_READS.homepage.group]);
    expect(cachedReadGroupsFor(['categories'])).toEqual([CACHED_READS.categories.group]);
    expect(cachedReadGroupsFor(['games'])).toEqual([
      CACHED_READS.gameLists.group,
      CACHED_READS.suggestions.group,
    ]);
    expect(cachedReadGroupsFor(['settings'])).toEqual([
      CACHED_READS.publicSettings.group,
      CACHED_READS.playerSettings.group,
      CACHED_READS.seoSettings.group,
    ]);
    expect(cachedReadGroupsFor(['seo'])).toEqual([CACHED_READS.seoSettings.group]);
    expect(cachedReadGroupsFor(['navigation'])).toEqual([CACHED_READS.navigation.group]);
    expect(cachedReadGroupsFor(['ads'])).toEqual([CACHED_READS.adsConfig.group]);
    // The ad configuration and ads.txt share one group, so any ad change makes both stale.
    expect(CACHED_READS.adsTxt.group).toBe(CACHED_READS.adsConfig.group);
    expect(CACHED_READS.redirects.group).toBe(CACHED_READS.seoSettings.group);
    // The player and games settings share the `settings` group, so any settings save makes both stale.
    expect(CACHED_READS.gamesSettings.group).toBe(CACHED_READS.playerSettings.group);
    // Both SEO reads share one group, so one tag makes both stale.
    expect(CACHED_READS.publicSeoSettings.group).toBe(CACHED_READS.seoSettings.group);
  });

  it('gives each group once and nothing for tags no cached read depends on', () => {
    expect(cachedReadGroupsFor(['games', 'home', 'games', 'game:car-racing', 'settings'])).toEqual([
      CACHED_READS.gameLists.group,
      CACHED_READS.suggestions.group,
      CACHED_READS.homepage.group,
      CACHED_READS.publicSettings.group,
      CACHED_READS.playerSettings.group,
      CACHED_READS.seoSettings.group,
    ]);
    expect(cachedReadGroupsFor(['tags', 'game:car-racing', 'collection:new'])).toEqual([]);
  });

  it('keeps every read within the time limits of kyp/backend/caching.md section 4', () => {
    expect(CACHED_READS.homepage.ttlSeconds).toBe(300);
    expect(CACHED_READS.categories.ttlSeconds).toBe(600);
    expect(CACHED_READS.gameLists.ttlSeconds).toBe(300);
    expect(CACHED_READS.suggestions.ttlSeconds).toBe(120);
    expect(CACHED_READS.publicSettings.ttlSeconds).toBe(600);
    expect(CACHED_READS.playerSettings.ttlSeconds).toBe(600);
    expect(CACHED_READS.gamesSettings.ttlSeconds).toBe(600);
    expect(CACHED_READS.seoSettings.ttlSeconds).toBe(600);
    expect(CACHED_READS.publicSeoSettings.ttlSeconds).toBe(600);
    expect(CACHED_READS.redirects.ttlSeconds).toBe(600);
    expect(CACHED_READS.navigation.ttlSeconds).toBe(600);
    expect(CACHED_READS.adsConfig.ttlSeconds).toBe(300);
    expect(CACHED_READS.adsTxt.ttlSeconds).toBe(600);
  });
});
