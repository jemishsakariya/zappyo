import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AnalyticsEntrySchema, PageViewEventSchema } from '@zappyo/validation';

import { AnalyticsPageMarker } from '../components/analytics-page-marker';
import { arrivalEntryOf, hostOf } from './arrival-entry';
import { isAutomatedBrowser, shouldSendAnalytics } from './analytics-gate';
import { NO_PAGE_DETAILS, readPageDetails } from './page-details';
import { isCountedPath, pageTypeOfPath } from './page-types';
import { pageViewOf } from './page-view';

const GAME_ID = '0190f0f0-0000-7000-8000-0000000000aa';
const CATEGORY_ID = '0190f0f0-0000-7000-8000-0000000000bb';

describe('pageTypeOfPath', () => {
  it.each([
    ['/', 'HOME'],
    ['/games/car-racing', 'GAME'],
    ['/games', 'GAME_LIST'],
    ['/popular-games', 'GAME_LIST'],
    ['/trending-games', 'GAME_LIST'],
    ['/new-games', 'GAME_LIST'],
    ['/category/racing', 'CATEGORY'],
    ['/tag/cars', 'TAG'],
    ['/collection/best', 'COLLECTION'],
    ['/search', 'SEARCH'],
    ['/blog', 'BLOG'],
    ['/blog/category/news', 'BLOG'],
    ['/blog/a-post', 'BLOG_POST'],
    ['/faq', 'FAQ'],
    ['/contact-us', 'CONTACT'],
    ['/submit-game', 'SUBMIT_GAME'],
    ['/favorites', 'ACCOUNT'],
    ['/recently-played', 'ACCOUNT'],
    ['/about-us', 'CMS_PAGE'],
    ['/some/deep/path', 'OTHER'],
  ])('%s is a %s page', (path, pageType) => {
    expect(pageTypeOfPath(path)).toBe(pageType);
  });

  it('never counts the admin previews or the internal pages', () => {
    expect(isCountedPath('/preview/games/draft')).toBe(false);
    expect(isCountedPath('/internal/gallery')).toBe(false);
    expect(isCountedPath('/')).toBe(true);
    expect(isCountedPath('/games/car-racing')).toBe(true);
  });
});

describe('page details and the page view', () => {
  it('reads the marker a page draws, and nothing from a page without one', () => {
    const { container, rerender } = render(
      <AnalyticsPageMarker pageType="GAME" gameId={GAME_ID} />,
    );
    expect(readPageDetails(container)).toEqual({
      pageType: 'GAME',
      gameId: GAME_ID,
      categoryId: null,
    });
    expect(container.firstElementChild?.hasAttribute('hidden')).toBe(true);

    rerender(<AnalyticsPageMarker pageType="CATEGORY" categoryId={CATEGORY_ID} />);
    expect(readPageDetails(container)).toEqual({
      pageType: 'CATEGORY',
      gameId: null,
      categoryId: CATEGORY_ID,
    });
    expect(readPageDetails(document.createElement('div'))).toEqual(NO_PAGE_DETAILS);
  });

  it('ignores a marker value that is no page type and no id', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<span data-analytics-page-type="ADMIN" data-analytics-game-id="car-racing"></span>';
    expect(readPageDetails(root)).toEqual(NO_PAGE_DETAILS);
  });

  it('builds page views the event schema accepts: path only, the page type, the referrer host', () => {
    const game = pageViewOf('/games/car-racing', { ...NO_PAGE_DETAILS, gameId: GAME_ID }, null);
    expect(game).toEqual({
      path: '/games/car-racing',
      pageType: 'GAME',
      referrerHost: null,
      gameId: GAME_ID,
    });
    const notFound = pageViewOf(
      '/games/missing',
      { ...NO_PAGE_DETAILS, pageType: 'NOT_FOUND' },
      'zappyo.test',
    );
    expect(notFound).toEqual({
      path: '/games/missing',
      pageType: 'NOT_FOUND',
      referrerHost: 'zappyo.test',
    });
    const long = pageViewOf(`/${'a'.repeat(400)}`, NO_PAGE_DETAILS, null);
    for (const properties of [game, notFound, long]) {
      expect(
        PageViewEventSchema.safeParse({
          name: 'page_view',
          occurredAt: '2026-12-17T10:00:00.000Z',
          properties,
        }).success,
      ).toBe(true);
    }
  });
});

describe('arrival entry', () => {
  it('keeps the referrer host only, never the address or the query', () => {
    expect(hostOf('https://WWW.Example.com/path?q=secret#x')).toBe('www.example.com');
    expect(hostOf('')).toBeNull();
    expect(hostOf('not an address')).toBeNull();
  });

  it('gives null for a direct visit or a referrer from our own site', () => {
    expect(arrivalEntryOf({ referrer: '', search: '', ownHost: 'zappyo.test' })).toBeNull();
    expect(
      arrivalEntryOf({ referrer: 'https://zappyo.test/games', search: '', ownHost: 'zappyo.test' }),
    ).toBeNull();
  });

  it('keeps the campaign source and medium, and drops a value the schema refuses', () => {
    const entry = arrivalEntryOf({
      referrer: 'https://news.example.org/',
      search: `?utm_source=Newsletter&utm_medium=${'x'.repeat(500)}&email=someone@example.com`,
      ownHost: 'zappyo.test',
    });
    expect(entry).not.toBeNull();
    expect(AnalyticsEntrySchema.parse(entry)).toEqual(entry);
    expect(entry?.referrerHost).toBe('news.example.org');
    expect(entry?.campaignMedium).toBeNull();
    expect(JSON.stringify(entry)).not.toContain('someone@example.com');
  });
});

describe('analytics gate', () => {
  const on = { isCollecting: true, isMaintenance: false, countsAutomatedBrowsers: false };

  it('sends only while collecting and not in maintenance', () => {
    expect(shouldSendAnalytics(on, false)).toBe(true);
    expect(shouldSendAnalytics({ ...on, isCollecting: false }, false)).toBe(false);
    expect(shouldSendAnalytics({ ...on, isMaintenance: true }, false)).toBe(false);
  });

  it('skips an automated browser unless the configuration counts them', () => {
    expect(shouldSendAnalytics(on, true)).toBe(false);
    expect(shouldSendAnalytics({ ...on, countsAutomatedBrowsers: true }, true)).toBe(true);
    try {
      Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true });
      expect(isAutomatedBrowser(navigator)).toBe(true);
      Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true });
      expect(isAutomatedBrowser(navigator)).toBe(false);
    } finally {
      Reflect.deleteProperty(navigator, 'webdriver');
    }
  });
});
