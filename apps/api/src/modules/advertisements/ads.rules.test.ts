import { googleAdsTxtLine } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { tagsForAdsChange } from './ads.changes.js';
import {
  adChannelIdOf,
  adsTxtHasLine,
  allowedPageTypesOf,
  canFillPlacement,
  checkProvider,
  pageTypesNotAllowed,
  publisherIdOf,
  storedPublicConfigOf,
  unitProblemOf,
} from './ads.rules.js';

const PUBLISHER = 'ca-pub-1234567890123456';

describe('storedPublicConfigOf', () => {
  it('reads stored values on top of the defaults', () => {
    expect(storedPublicConfigOf('h5_games_ads', { publisherId: PUBLISHER })).toEqual({
      publisherId: PUBLISHER,
      adChannelId: null,
    });
    expect(storedPublicConfigOf('internal_promo', {})).toEqual({});
  });

  it('reads a broken stored row as the defaults, so it never reaches the website', () => {
    expect(storedPublicConfigOf('adsense_display', { publisherId: 'pub-1' })).toEqual({
      publisherId: null,
    });
    expect(storedPublicConfigOf('adsense_display', 'not an object')).toEqual({ publisherId: null });
    expect(storedPublicConfigOf('adsense_display', { script: '<script>' })).toEqual({
      publisherId: null,
    });
  });

  it('gives the ids, or null', () => {
    expect(publisherIdOf({ publisherId: PUBLISHER })).toBe(PUBLISHER);
    expect(publisherIdOf({})).toBeNull();
    expect(publisherIdOf({ publisherId: 42 })).toBeNull();
    expect(adChannelIdOf({ adChannelId: '77' })).toBe('77');
    expect(adChannelIdOf({ adChannelId: '' })).toBeNull();
  });
});

describe('adsTxtHasLine', () => {
  const line = googleAdsTxtLine(PUBLISHER);

  it('finds the line whatever its spaces, case, comment or authority id', () => {
    expect(adsTxtHasLine(`${line}\n`, line)).toBe(true);
    expect(
      adsTxtHasLine('# ours\nGOOGLE.com,pub-1234567890123456,direct # main account\n', line),
    ).toBe(true);
    expect(adsTxtHasLine('google.com, pub-1234567890123456, DIRECT', line)).toBe(true);
  });

  it('does not find another account or relationship', () => {
    expect(adsTxtHasLine('', line)).toBe(false);
    expect(adsTxtHasLine('google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0', line)).toBe(
      false,
    );
    expect(adsTxtHasLine('google.com, pub-1234567890123456, RESELLER', line)).toBe(false);
    expect(adsTxtHasLine(`# ${line}`, line)).toBe(false);
  });
});

describe('checkProvider', () => {
  const line = googleAdsTxtLine(PUBLISHER);

  it('passes internal promotions: they need no account', () => {
    expect(checkProvider('internal_promo', {}, '').status).toBe('OK');
  });

  it('asks for the publisher id first', () => {
    for (const key of ['adsense_display', 'h5_games_ads'] as const) {
      expect(checkProvider(key, { publisherId: null }, line)).toEqual({
        status: 'PROBLEM',
        message: 'Enter the publisher id first.',
      });
    }
  });

  it('needs Google’s ads.txt line for AdSense, and names the line to add', () => {
    const missing = checkProvider('adsense_display', { publisherId: PUBLISHER }, '');
    expect(missing.status).toBe('PROBLEM');
    expect(missing.message).toContain(line);
    expect(checkProvider('adsense_display', { publisherId: PUBLISHER }, line).status).toBe('OK');
  });

  it('passes H5 Games Ads with a publisher id and says approval cannot be checked', () => {
    const check = checkProvider('h5_games_ads', { publisherId: PUBLISHER }, '');
    expect(check.status).toBe('OK');
    expect(check.message).toContain('cannot be checked here');
  });
});

describe('placement page types', () => {
  it('lets a system placement narrow its own list, never widen it', () => {
    expect(allowedPageTypesOf('category_infeed', true)).toEqual([
      'category',
      'tag',
      'collection',
      'games_list',
      'search',
    ]);
    expect(pageTypesNotAllowed('category_infeed', true, ['tag'])).toEqual([]);
    expect(pageTypesNotAllowed('category_infeed', true, ['tag', 'game'])).toEqual(['game']);
  });

  it('keeps a placement an admin added on the homepage', () => {
    expect(allowedPageTypesOf('home_extra', false)).toEqual(['home']);
    expect(pageTypesNotAllowed('home_extra', false, ['home'])).toEqual([]);
    expect(pageTypesNotAllowed('home_extra', false, ['home', 'blog_post'])).toEqual(['blog_post']);
    // A key that looks like a system key is still a custom placement when the row is not a system row.
    expect(allowedPageTypesOf('game_sidebar', false)).toEqual(['home']);
  });

  it('is filled only by a provider that serves display ads', () => {
    expect(canFillPlacement('adsense_display')).toBe(true);
    expect(canFillPlacement('internal_promo')).toBe(true);
    expect(canFillPlacement('h5_games_ads')).toBe(false);
  });
});

describe('unitProblemOf (the provider and format table)', () => {
  const unit = {
    provider: 'adsense_display' as const,
    format: 'DISPLAY' as const,
    providerUnitId: '1234567890',
    hasPlacement: true,
  };

  it('accepts an AdSense display unit and an H5 Games Ads in-game unit', () => {
    expect(unitProblemOf(unit)).toBeNull();
    expect(unitProblemOf({ ...unit, hasPlacement: false })).toBeNull();
    for (const format of ['INTERSTITIAL', 'REWARDED'] as const) {
      expect(
        unitProblemOf({
          provider: 'h5_games_ads',
          format,
          providerUnitId: '',
          hasPlacement: false,
        }),
      ).toBeNull();
    }
  });

  it.each([
    ['an internal promotion unit', { provider: 'internal_promo' as const }, 'provider'],
    ['a rewarded AdSense unit', { format: 'REWARDED' as const }, 'format'],
    ['an interstitial AdSense unit', { format: 'INTERSTITIAL' as const }, 'format'],
    [
      'a display H5 Games Ads unit',
      { provider: 'h5_games_ads' as const, providerUnitId: '' },
      'format',
    ],
    ['an AdSense unit without its id', { providerUnitId: '' }, 'providerUnitId'],
    ['an AdSense unit id of 9 digits', { providerUnitId: '123456789' }, 'providerUnitId'],
    ['an AdSense unit id with letters', { providerUnitId: '12345abcde' }, 'providerUnitId'],
    [
      'an H5 Games Ads unit with an id',
      { provider: 'h5_games_ads' as const, format: 'REWARDED' as const, providerUnitId: '1' },
      'providerUnitId',
    ],
    [
      'an in-game unit in a placement',
      { provider: 'h5_games_ads' as const, format: 'INTERSTITIAL' as const, providerUnitId: '' },
      'placementId',
    ],
  ])('refuses %s', (_name, change, path) => {
    expect(unitProblemOf({ ...unit, ...change })?.path).toBe(path);
  });
});

describe('tagsForAdsChange', () => {
  it('refreshes ads, and the public settings too for a provider change', () => {
    expect(tagsForAdsChange('inventory')).toEqual(['ads']);
    expect(tagsForAdsChange('provider')).toEqual(['ads', 'settings']);
  });
});
