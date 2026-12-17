/**
 * The bot and abuse rules the API applies to each analytics request (P7-BE-03, kyp/backend/analytics.md
 * section 5). Basic and honest, not perfect: a known bot or an automated browser is stored with
 * `is_suspected_bot` and left out of every summary; a request with no plausible browser headers is dropped.
 */

/** Shorter user agents are not a browser's. */
export const MIN_BROWSER_USER_AGENT_LENGTH = 10;

/** Crawlers, link previews and HTTP libraries. */
export const KNOWN_BOT_PATTERN =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|embedly|preview|mediapartners|adsbot|feedfetcher|google-inspectiontool|apis-google|curl\/|wget\/|python-requests|python-urllib|aiohttp|httpclient|okhttp|go-http-client|java\/|libwww|axios\/|node-fetch|undici|scrapy|postman/i;

/** Headless and automated browsers. The only rule `ANALYTICS_TEST_TRAFFIC=allow` lifts. */
export const AUTOMATED_BROWSER_PATTERN =
  /HeadlessChrome|PhantomJS|Puppeteer|Playwright|Cypress|SlimerJS|Selenium|webdriver|Chrome-Lighthouse/i;

/** The request headers the rules read. */
export interface BotSignals {
  userAgent: string | undefined;
  /** `Sec-CH-UA`: Chrome lists `HeadlessChrome` here even when the user agent hides it. */
  clientHintBrands: string | undefined;
}

export interface BotRuleOptions {
  /** `ANALYTICS_TEST_TRAFFIC=allow` (test servers only): automated browsers count as visitors. */
  countsAutomatedBrowsers: boolean;
}

/** Whether the request looks like it came from a browser at all; if not, its events are dropped. */
export function hasPlausibleBrowserHeaders({ userAgent }: BotSignals): boolean {
  return userAgent !== undefined && userAgent.trim().length >= MIN_BROWSER_USER_AGENT_LENGTH;
}

/** Whether the request's events are stored as a suspected bot's. */
export function isSuspectedBot(signals: BotSignals, options: BotRuleOptions): boolean {
  const userAgent = signals.userAgent ?? '';
  if (KNOWN_BOT_PATTERN.test(userAgent)) {
    return true;
  }
  if (options.countsAutomatedBrowsers) {
    return false;
  }
  return (
    AUTOMATED_BROWSER_PATTERN.test(userAgent) ||
    AUTOMATED_BROWSER_PATTERN.test(signals.clientHintBrands ?? '')
  );
}
