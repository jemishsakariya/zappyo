/**
 * What the API decides about an analytics event that the browser must not (P7-BE-03, kyp/backend/analytics.md
 * section 3): the device class from the user agent, the country from the CDN's header, the traffic source
 * from how the tab arrived, and whether a search text may be stored. Pure functions, tested with tables.
 */
import {
  ANALYTICS_COUNTRY_UNKNOWN,
  type AnalyticsEntry,
  type DeviceClass,
  type TrafficSource,
} from '@zappyo/validation';

// ── Device ────────────────────────────────────────────────────────────────────────────────────────────

/** Tablets first: an Android tablet has no `Mobile` in its user agent. */
const TABLET_PATTERN = /iPad|Tablet|PlayBook|Silk\/|Kindle|Android(?!.*Mobile)/i;
const MOBILE_PATTERN = /Mobi|iPhone|iPod|Android|Windows Phone|BlackBerry|Opera Mini|IEMobile/i;
const DESKTOP_PATTERN = /Windows NT|Macintosh|X11|Linux|CrOS/i;

/**
 * The device class of a user agent. An iPad with a desktop user agent (iPadOS asks for desktop sites by
 * default) reads as `DESKTOP`: the user agent is all the API has.
 */
export function deviceOf(userAgent: string | undefined): DeviceClass {
  if (userAgent === undefined || userAgent === '') {
    return 'UNKNOWN';
  }
  if (TABLET_PATTERN.test(userAgent)) {
    return 'TABLET';
  }
  if (MOBILE_PATTERN.test(userAgent)) {
    return 'MOBILE';
  }
  if (DESKTOP_PATTERN.test(userAgent)) {
    return 'DESKTOP';
  }
  return 'UNKNOWN';
}

// ── Country ───────────────────────────────────────────────────────────────────────────────────────────

/** Codes CDNs send when they do not know the country (`XX`) or for Tor (`T1`). */
const NOT_A_COUNTRY: ReadonlySet<string> = new Set(['XX', 'T1', 'ZZ']);

/**
 * The two-letter country a CDN header names (`countryHeaderOf`), or `UNKNOWN`. Never a city or anything
 * finer. The CDN is not chosen yet (kyp/deployment.md); without one every country is `UNKNOWN`.
 */
export function countryOf(headerValue: string | undefined): string {
  const code = headerValue?.trim().toUpperCase() ?? '';
  if (!/^[A-Z]{2}$/.test(code) || NOT_A_COUNTRY.has(code)) {
    return ANALYTICS_COUNTRY_UNKNOWN;
  }
  return code;
}

// ── Traffic source ────────────────────────────────────────────────────────────────────────────────────

/** Search engines, by host. A host matches its own name and every subdomain of it. */
export const SEARCH_ENGINE_HOSTS: readonly RegExp[] = [
  /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/,
  /(^|\.)bing\.com$/,
  /(^|\.)duckduckgo\.com$/,
  /(^|\.)search\.yahoo\.com$/,
  /(^|\.)yandex\.[a-z]{2,3}$/,
  /(^|\.)baidu\.com$/,
  /(^|\.)ecosia\.org$/,
  /(^|\.)search\.brave\.com$/,
  /(^|\.)qwant\.com$/,
  /(^|\.)startpage\.com$/,
  /(^|\.)naver\.com$/,
  /(^|\.)seznam\.cz$/,
];

/** Social sites and their link shorteners, by host. */
export const SOCIAL_HOSTS: readonly RegExp[] = [
  /(^|\.)facebook\.com$/,
  /(^|\.)instagram\.com$/,
  /(^|\.)threads\.net$/,
  /^t\.co$/,
  /(^|\.)twitter\.com$/,
  /(^|\.)x\.com$/,
  /(^|\.)linkedin\.com$/,
  /^lnkd\.in$/,
  /(^|\.)reddit\.com$/,
  /(^|\.)youtube\.com$/,
  /(^|\.)tiktok\.com$/,
  /(^|\.)pinterest\.[a-z]{2,3}(\.[a-z]{2})?$/,
  /(^|\.)discord(app)?\.com$/,
  /^t\.me$/,
  /(^|\.)vk\.com$/,
  /(^|\.)bsky\.app$/,
  /(^|\.)tumblr\.com$/,
  /(^|\.)snapchat\.com$/,
];

/** `www.example.com` and `example.com` are one site; a port is ignored. */
function siteOf(host: string): string {
  return host
    .toLowerCase()
    .replace(/:\d+$/, '')
    .replace(/^www\./, '');
}

/**
 * Where a tab came from (analytics.md section 3): campaign parameters first, then no referrer or our own
 * site (`DIRECT`), a search engine, a social site, and any other site (`REFERRAL`).
 *
 * @param ownHost The website's host (`zappyo.games`): a referrer from our own pages is not a referral.
 */
export function trafficSourceOf(entry: AnalyticsEntry | undefined, ownHost: string): TrafficSource {
  if (entry === undefined) {
    return 'DIRECT';
  }
  if (entry.campaignSource !== null || entry.campaignMedium !== null) {
    return 'CAMPAIGN';
  }
  if (entry.referrerHost === null) {
    return 'DIRECT';
  }
  const referrer = siteOf(entry.referrerHost);
  if (referrer === siteOf(ownHost)) {
    return 'DIRECT';
  }
  if (SEARCH_ENGINE_HOSTS.some((pattern) => pattern.test(referrer))) {
    return 'SEARCH_ENGINE';
  }
  if (SOCIAL_HOSTS.some((pattern) => pattern.test(referrer))) {
    return 'SOCIAL';
  }
  return 'REFERRAL';
}

// ── Search text ───────────────────────────────────────────────────────────────────────────────────────

/** Something shaped like an email address. */
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;
/** Eight or more digits, even with spaces, dots, dashes or brackets between them: a phone or card number. */
const LONG_NUMBER_PATTERN = /(?:\d[\s\-().]*){8,}/;

/**
 * Whether a normalised search text may be stored (analytics.md section 4). A search that looks like an
 * email address or a long number is personal data typed into the wrong box: the search still counts, its
 * text is left out.
 */
export function isStorableSearchQuery(query: string): boolean {
  return !EMAIL_PATTERN.test(query) && !LONG_NUMBER_PATTERN.test(query);
}
