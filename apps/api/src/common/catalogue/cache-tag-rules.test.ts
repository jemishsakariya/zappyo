/** The tag-mapping function of each module (kyp/backend/caching.md section 6). */
import type { UpdateGameBody } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { tagsForCategoryChange } from '../../modules/categories/categories.cache-tags.js';
import { tagsForCollectionChange } from '../../modules/collections/collections.cache-tags.js';
import { changeKindOf, tagsForGameOrderChange } from '../../modules/games/games.cache-tags.js';
import { tagsForHomepageChange } from '../../modules/homepage/homepage.cache-tags.js';
import { tagsForSettingsChange } from '../../modules/settings/settings.cache-tags.js';
import { tagsForTagChange } from '../../modules/tags/tags.cache-tags.js';
import {
  tagsForGameChange,
  tagsForGameChanges,
  type GameCacheChange,
  type GameCacheFacts,
} from './game-cache-tags.js';

const UPDATED_AT = '2026-12-15T10:00:00.000Z';

function game(overrides: Partial<GameCacheFacts> = {}): GameCacheFacts {
  return {
    slug: 'car-racing',
    isPublic: true,
    categorySlugs: ['racing'],
    tagSlugs: ['cars'],
    collectionSlugs: [],
    ...overrides,
  };
}

const FULL_SET = [
  'game:car-racing',
  'games',
  'home',
  'categories',
  'tags',
  'category:racing',
  'tag:cars',
];

describe('tagsForGameChange', () => {
  it('refreshes nothing for a game the public sees neither before nor after', () => {
    const hidden = game({ isPublic: false });
    expect(tagsForGameChange(hidden, hidden, 'listing')).toEqual([]);
    expect(tagsForGameChange(null, hidden, 'listing')).toEqual([]);
    expect(tagsForGameChange(hidden, null, 'listing')).toEqual([]);
  });

  it('refreshes the page, the lists and its categories and tags when it is published', () => {
    expect(tagsForGameChange(game({ isPublic: false }), game(), 'page')).toEqual(FULL_SET);
  });

  it('refreshes the same set when it disappears, including deleted forever', () => {
    expect(tagsForGameChange(game(), game({ isPublic: false }), 'page')).toEqual(FULL_SET);
    expect(tagsForGameChange(game(), null, 'listing')).toEqual(FULL_SET);
  });

  it('refreshes only the game page for a page-only edit', () => {
    expect(tagsForGameChange(game(), game(), 'page')).toEqual(['game:car-racing']);
  });

  it('refreshes the old and the new categories when they change', () => {
    expect(tagsForGameChange(game(), game({ categorySlugs: ['sports'] }), 'listing')).toEqual([
      ...FULL_SET,
      'category:sports',
    ]);
  });

  it('refreshes the collection pages and the collection list for a game in a collection', () => {
    const inCollection = game({ collectionSlugs: ['best-of-2026'] });
    expect(tagsForGameChange(inCollection, inCollection, 'listing')).toEqual([
      ...FULL_SET,
      'collection:best-of-2026',
      'collections',
    ]);
  });

  it('refreshes the old and the new page and the SEO tag on a new slug, even for a page edit', () => {
    expect(tagsForGameChange(game(), game({ slug: 'car-racing-2' }), 'page')).toEqual([
      'game:car-racing',
      'game:car-racing-2',
      'games',
      'home',
      'categories',
      'tags',
      'category:racing',
      'tag:cars',
      'seo',
    ]);
  });

  it('combines several games without repeating a tag', () => {
    const before = new Map([
      ['a', game({ slug: 'a', isPublic: false })],
      ['b', game({ slug: 'b', isPublic: false })],
    ]);
    const after = new Map([
      ['a', game({ slug: 'a' })],
      ['b', game({ slug: 'b' })],
    ]);
    expect(tagsForGameChanges(before, after, 'listing')).toEqual([
      'game:a',
      'games',
      'home',
      'categories',
      'tags',
      'category:racing',
      'tag:cars',
      'game:b',
    ]);
  });
});

describe('changeKindOf (game edits)', () => {
  const cases: Array<[Omit<UpdateGameBody, 'updatedAt'>, GameCacheChange]> = [
    [{ title: 'New title' }, 'listing'],
    [{ slug: 'new-slug' }, 'listing'],
    [{ categoryIds: [] }, 'listing'],
    [{ tagIds: [] }, 'listing'],
    [{ isFeatured: true }, 'listing'],
    [{ longDescriptionHtml: '<p>More</p>' }, 'page'],
    [{ controls: [] }, 'page'],
    [{ developerName: 'Studio' }, 'page'],
  ];
  it.each(cases)('%j is a %s change', (change, kind) => {
    expect(changeKindOf({ ...change, updatedAt: UPDATED_AT })).toBe(kind);
  });

  it('the manual order refreshes every game list and the homepage', () => {
    expect(tagsForGameOrderChange()).toEqual(['games', 'home']);
  });
});

describe('the other modules', () => {
  it('a category change refreshes the lists, the menus, its pages and the pages of its games', () => {
    expect(tagsForCategoryChange(['puzzle', 'logic'], ['sudoku'])).toEqual([
      'categories',
      'navigation',
      'home',
      'games',
      'category:puzzle',
      'category:logic',
      'game:sudoku',
    ]);
    expect(tagsForCategoryChange(['puzzle', 'puzzle'])).toEqual([
      'categories',
      'navigation',
      'home',
      'games',
      'category:puzzle',
    ]);
  });

  it('a tag change refreshes the tag list, its pages and the pages of its games', () => {
    expect(tagsForTagChange(['retro', 'old-school'], ['pong'])).toEqual([
      'tags',
      'tag:retro',
      'tag:old-school',
      'game:pong',
    ]);
  });

  it('a collection change refreshes only when the public sees it before or after', () => {
    const draft = { slug: 'best-of-2026', status: 'DRAFT' };
    const published = { slug: 'best-of-2026', status: 'PUBLISHED' };
    expect(tagsForCollectionChange(draft, draft)).toEqual([]);
    expect(tagsForCollectionChange(null, draft)).toEqual([]);
    expect(tagsForCollectionChange(draft, published)).toEqual([
      'collections',
      'collection:best-of-2026',
      'home',
      'navigation',
    ]);
    expect(tagsForCollectionChange(published, null)).toEqual([
      'collections',
      'collection:best-of-2026',
      'home',
      'navigation',
    ]);
    expect(tagsForCollectionChange(published, { slug: 'top-picks', status: 'PUBLISHED' })).toEqual([
      'collections',
      'collection:best-of-2026',
      'collection:top-picks',
      'home',
      'navigation',
      'seo',
    ]);
    // A draft's new slug moves no public address.
    expect(tagsForCollectionChange(draft, { slug: 'top-picks', status: 'PUBLISHED' })).toEqual([
      'collections',
      'collection:top-picks',
      'home',
      'navigation',
    ]);
  });

  it('a moved public address also refreshes seo (the redirects and the sitemap)', () => {
    expect(tagsForCategoryChange(['puzzle', 'logic'], [], { pathMoved: true })).toEqual([
      'categories',
      'navigation',
      'home',
      'games',
      'category:puzzle',
      'category:logic',
      'seo',
    ]);
    expect(tagsForTagChange(['retro', 'old-school'], [], { pathMoved: true })).toEqual([
      'tags',
      'tag:retro',
      'tag:old-school',
      'seo',
    ]);
  });

  it('a homepage change refreshes the homepage; a settings change the settings', () => {
    expect(tagsForHomepageChange()).toEqual(['home']);
    expect(tagsForSettingsChange('branding')).toEqual(['settings']);
    expect(tagsForSettingsChange('player')).toEqual(['settings', 'games', 'home']);
    expect(tagsForSettingsChange('seo')).toEqual(['settings', 'seo']);
  });

  it('a general settings change also refreshes seo: the site name and tagline fill every page’s title', () => {
    expect(tagsForSettingsChange('general')).toEqual(['settings', 'seo']);
  });

  it('an ads or consent settings change refreshes the ad configuration and the public settings', () => {
    expect(tagsForSettingsChange('ads')).toEqual(['settings', 'ads']);
    expect(tagsForSettingsChange('consent')).toEqual(['settings', 'ads']);
  });
});
