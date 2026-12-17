/**
 * The dimensions analytics numbers are split and filtered by (kyp/backend/analytics.md sections 3, 6 and
 * 7). The API decides each of them when an event arrives (P7-BE-03); the browser never sends them.
 */
import { z } from 'zod';

/** The device class the API reads from the user agent. `UNKNOWN` when it cannot tell. */
export const DEVICE_CLASSES = ['DESKTOP', 'MOBILE', 'TABLET', 'UNKNOWN'] as const;
export const DeviceClassSchema = z.enum(DEVICE_CLASSES);

/**
 * Where a visit came from, from the referrer host and the campaign parameters of the page the tab opened
 * on: a campaign (`utm_*`) first, then a search engine or social site, then any other site (`REFERRAL`);
 * no referrer is `DIRECT`.
 */
export const TRAFFIC_SOURCES = [
  'DIRECT',
  'SEARCH_ENGINE',
  'SOCIAL',
  'REFERRAL',
  'CAMPAIGN',
] as const;
export const TrafficSourceSchema = z.enum(TRAFFIC_SOURCES);

/** Countries too small to keep on their own are summed as this (analytics.md section 6). */
export const ANALYTICS_COUNTRY_OTHER = 'OTHER';
/** The CDN sent no country. */
export const ANALYTICS_COUNTRY_UNKNOWN = 'UNKNOWN';

/** A country in summaries and filters: a two-letter code, `OTHER` or `UNKNOWN`. Never a city. */
export const AnalyticsCountrySchema = z.union([
  z.string().regex(/^[A-Z]{2}$/, 'Use a two-letter country code.'),
  z.literal(ANALYTICS_COUNTRY_OTHER),
  z.literal(ANALYTICS_COUNTRY_UNKNOWN),
]);

export type DeviceClass = z.infer<typeof DeviceClassSchema>;
export type TrafficSource = z.infer<typeof TrafficSourceSchema>;
export type AnalyticsCountry = z.infer<typeof AnalyticsCountrySchema>;
