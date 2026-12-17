import { afterEach, describe, expect, it, vi } from 'vitest';

import { FULL_CONSENT, NO_CONSENT } from '@zappyo/ad-providers';

import {
  GOOGLE_TAG_ATTRIBUTE,
  googleTagUrl,
  isGoogleAnalyticsAllowed,
  loadGoogleAnalytics,
  pageGtag,
  sendGooglePageView,
} from './google-analytics';

const MEASUREMENT_ID = 'G-TEST1234';

afterEach(() => {
  document.head.querySelectorAll(`script[${GOOGLE_TAG_ATTRIBUTE}]`).forEach((script) => {
    script.remove();
  });
  Reflect.deleteProperty(window, 'gtag');
});

describe('Google Analytics', () => {
  it('is allowed only with a measurement id and settled consent to analytics', () => {
    expect(isGoogleAnalyticsAllowed(MEASUREMENT_ID, FULL_CONSENT, true)).toBe(true);
    expect(isGoogleAnalyticsAllowed(null, FULL_CONSENT, true)).toBe(false);
    expect(isGoogleAnalyticsAllowed(MEASUREMENT_ID, NO_CONSENT, true)).toBe(false);
    expect(isGoogleAnalyticsAllowed(MEASUREMENT_ID, FULL_CONSENT, false)).toBe(false);
    expect(
      isGoogleAnalyticsAllowed(MEASUREMENT_ID, { ...FULL_CONSENT, analyticsAllowed: false }, true),
    ).toBe(false);
  });

  it('adds the Google tag once, configured without its own page view', () => {
    const gtag = vi.fn();
    loadGoogleAnalytics(MEASUREMENT_ID, document, gtag);
    loadGoogleAnalytics(MEASUREMENT_ID, document, gtag);

    const scripts = document.head.querySelectorAll(`script[${GOOGLE_TAG_ATTRIBUTE}]`);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.getAttribute('src')).toBe(
      'https://www.googletagmanager.com/gtag/js?id=G-TEST1234',
    );
    expect(googleTagUrl(MEASUREMENT_ID)).toBe(scripts[0]?.getAttribute('src'));
    expect(gtag).toHaveBeenCalledTimes(2);
    expect(gtag).toHaveBeenCalledWith('config', MEASUREMENT_ID, { send_page_view: false });
  });

  it('sends a page view with the address but never the query string', () => {
    const gtag = vi.fn();
    sendGooglePageView(
      gtag,
      MEASUREMENT_ID,
      { origin: 'https://zappyo.test', pathname: '/search' },
      'Search',
    );
    expect(gtag).toHaveBeenCalledWith('event', 'page_view', {
      send_to: MEASUREMENT_ID,
      page_location: 'https://zappyo.test/search',
      page_title: 'Search',
    });
  });

  it('uses the page’s gtag when the Consent Mode script made one, and none otherwise', () => {
    expect(pageGtag(window)).toBeNull();
    const calls: unknown[][] = [];
    Reflect.set(window, 'gtag', (...parameters: unknown[]) => {
      calls.push(parameters);
    });
    pageGtag(window)?.('event', 'x');
    expect(calls).toEqual([['event', 'x']]);
  });
});
