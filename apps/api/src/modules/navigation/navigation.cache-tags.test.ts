import { describe, expect, it } from 'vitest';

import { cachedReadGroupsFor, CACHED_READS } from '../../common/cache/cached-reads.js';
import { tagsForNavigationChange } from './navigation.cache-tags.js';

describe('tagsForNavigationChange', () => {
  it('refreshes the navigation tag, which also makes the API’s cached menus stale', () => {
    expect(tagsForNavigationChange()).toEqual(['navigation']);
    expect(cachedReadGroupsFor(tagsForNavigationChange())).toEqual([CACHED_READS.navigation.group]);
  });
});
