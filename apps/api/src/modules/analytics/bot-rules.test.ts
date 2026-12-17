import { describe, expect, it } from 'vitest';

import { hasPlausibleBrowserHeaders, isSuspectedBot } from './bot-rules.js';

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADLESS_CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

const COUNTED = { countsAutomatedBrowsers: false };
const TEST_TRAFFIC = { countsAutomatedBrowsers: true };

function signals(userAgent: string | undefined, clientHintBrands?: string) {
  return { userAgent, clientHintBrands };
}

describe('hasPlausibleBrowserHeaders', () => {
  it('drops a request with no user agent or a very short one', () => {
    expect(hasPlausibleBrowserHeaders(signals(undefined))).toBe(false);
    expect(hasPlausibleBrowserHeaders(signals(''))).toBe(false);
    expect(hasPlausibleBrowserHeaders(signals('   x     '))).toBe(false);
    expect(hasPlausibleBrowserHeaders(signals(CHROME))).toBe(true);
  });
});

describe('isSuspectedBot', () => {
  it('counts an ordinary browser', () => {
    expect(isSuspectedBot(signals(CHROME), COUNTED)).toBe(false);
  });

  it.each([
    GOOGLEBOT,
    'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
    'curl/8.5.0',
    'python-requests/2.32.3',
    'Go-http-client/2.0',
    'Mozilla/5.0 (compatible; YandexSpider/3.0)',
  ])('flags the known bot %s', (userAgent) => {
    expect(isSuspectedBot(signals(userAgent), COUNTED)).toBe(true);
  });

  it('flags a headless browser by its user agent or its client hints', () => {
    expect(isSuspectedBot(signals(HEADLESS_CHROME), COUNTED)).toBe(true);
    expect(
      isSuspectedBot(signals(CHROME, '"Chromium";v="131", "HeadlessChrome";v="131"'), COUNTED),
    ).toBe(true);
    expect(isSuspectedBot(signals(`${CHROME} Chrome-Lighthouse`), COUNTED)).toBe(true);
  });

  it('lifts only the headless rule for test traffic: known bots stay bots', () => {
    expect(isSuspectedBot(signals(HEADLESS_CHROME), TEST_TRAFFIC)).toBe(false);
    expect(isSuspectedBot(signals(CHROME, '"HeadlessChrome";v="131"'), TEST_TRAFFIC)).toBe(false);
    expect(isSuspectedBot(signals(GOOGLEBOT), TEST_TRAFFIC)).toBe(true);
    expect(isSuspectedBot(signals('curl/8.5.0'), TEST_TRAFFIC)).toBe(true);
  });
});
