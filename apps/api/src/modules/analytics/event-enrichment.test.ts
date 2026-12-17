import { describe, expect, it } from 'vitest';

import { countryOf, deviceOf, isStorableSearchQuery, trafficSourceOf } from './event-enrichment.js';

const UA = {
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromebook:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  androidPhone:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  kindle:
    'Mozilla/5.0 (Linux; Android 9; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/131.3.1 like Chrome/131.0.0.0 Safari/537.36',
  windowsPhone:
    'Mozilla/5.0 (Windows Phone 10.0; Android 6.0.1; Microsoft; Lumia 950) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/52.0 Mobile Safari/537.36 Edge/15.14977',
} as const;

describe('deviceOf', () => {
  it.each([
    [UA.windowsChrome, 'DESKTOP'],
    [UA.macSafari, 'DESKTOP'],
    [UA.linuxFirefox, 'DESKTOP'],
    [UA.chromebook, 'DESKTOP'],
    [UA.iphone, 'MOBILE'],
    [UA.androidPhone, 'MOBILE'],
    [UA.windowsPhone, 'MOBILE'],
    [UA.androidTablet, 'TABLET'],
    [UA.ipad, 'TABLET'],
    [UA.kindle, 'TABLET'],
    ['SomeTool/1.0', 'UNKNOWN'],
    ['', 'UNKNOWN'],
    [undefined, 'UNKNOWN'],
  ] as const)('reads %s as %s', (userAgent, device) => {
    expect(deviceOf(userAgent)).toBe(device);
  });
});

describe('countryOf', () => {
  it.each([
    ['DE', 'DE'],
    [' us ', 'US'],
    ['XX', 'UNKNOWN'],
    ['T1', 'UNKNOWN'],
    ['DEU', 'UNKNOWN'],
    ['Berlin', 'UNKNOWN'],
    ['', 'UNKNOWN'],
    [undefined, 'UNKNOWN'],
  ] as const)('keeps %s as %s', (header, country) => {
    expect(countryOf(header)).toBe(country);
  });
});

describe('trafficSourceOf', () => {
  const OWN_HOST = 'zappyo.games';
  const entry = (referrerHost: string | null, campaignSource: string | null = null) => ({
    referrerHost,
    campaignSource,
    campaignMedium: null,
  });

  it.each([
    [undefined, 'DIRECT'],
    [entry(null), 'DIRECT'],
    [entry('zappyo.games'), 'DIRECT'],
    [entry('www.zappyo.games'), 'DIRECT'],
    [entry('www.google.com'), 'SEARCH_ENGINE'],
    [entry('www.google.co.uk'), 'SEARCH_ENGINE'],
    [entry('bing.com'), 'SEARCH_ENGINE'],
    [entry('duckduckgo.com'), 'SEARCH_ENGINE'],
    [entry('search.brave.com'), 'SEARCH_ENGINE'],
    [entry('yandex.ru'), 'SEARCH_ENGINE'],
    [entry('l.facebook.com'), 'SOCIAL'],
    [entry('t.co'), 'SOCIAL'],
    [entry('www.reddit.com'), 'SOCIAL'],
    [entry('www.youtube.com'), 'SOCIAL'],
    [entry('x.com'), 'SOCIAL'],
    [entry('games-blog.example.org'), 'REFERRAL'],
    [entry('notgoogle.com'), 'REFERRAL'],
    [entry('google.com.evil.example'), 'REFERRAL'],
    [entry('www.google.com', 'newsletter'), 'CAMPAIGN'],
    [{ referrerHost: null, campaignSource: null, campaignMedium: 'email' }, 'CAMPAIGN'],
  ] as const)('reads %j as %s', (from, source) => {
    expect(trafficSourceOf(from, OWN_HOST)).toBe(source);
  });

  it('ignores the port of a local website', () => {
    expect(trafficSourceOf(entry('localhost:3000'), 'localhost:3000')).toBe('DIRECT');
  });
});

describe('isStorableSearchQuery', () => {
  it.each([
    ['car racing', true],
    ['2048', true],
    ['fifa 2026', true],
    ['call of duty 4', true],
    ['someone@example.com', false],
    ['mail me at a.b@c.io please', false],
    ['555 123 4567', false],
    ['4111-1111-1111-1111', false],
    ['12345678', false],
  ] as const)('%s → %s', (query, storable) => {
    expect(isStorableSearchQuery(query)).toBe(storable);
  });
});
