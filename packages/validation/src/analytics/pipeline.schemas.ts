/**
 * What the API and the worker share about the analytics pipeline (kyp/backend/analytics.md section 3,
 * decision BE-0006): the Redis list events wait in, the shape of one buffered event, and the internal route
 * the worker calls after new scores or play counts are stored (decision 0030 section 4).
 *
 * The API decides everything a buffered event carries besides the browser's own fields: the device class,
 * country, traffic source, visitor hash and bot flag (P7-BE-03). The worker only checks the shape and stores
 * it (P7-BE-04).
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import {
  AnalyticsCountrySchema,
  DeviceClassSchema,
  TrafficSourceSchema,
} from './analytics-dimensions.js';
import { AnalyticsEventNameSchema } from './events.schemas.js';

const ENVIRONMENT_SHORT_NAMES = { development: 'dev', test: 'test', production: 'prod' } as const;

/**
 * The Redis list of buffered events: `zappyo:{env}[:{scope}]:analytics:buffer`, the key the API's
 * `redisKeys.key('analytics', 'buffer')` builds. Tests pass a scope so files never share a list.
 */
export function analyticsBufferKeyOf(
  environment: keyof typeof ENVIRONMENT_SHORT_NAMES,
  scope?: string,
): string {
  return ['zappyo', ENVIRONMENT_SHORT_NAMES[environment], scope, 'analytics', 'buffer']
    .filter((part) => part !== undefined && part !== '')
    .join(':');
}

/** A visitor hash: HMAC-SHA-256 of the per-tab id with the day's salt, as 64 hex characters. */
export const VisitorHashSchema = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * One event as the API pushes it onto the list and the worker stores it in `analytics_events`. Countries are
 * a two-letter code or `UNKNOWN` here; `OTHER` exists only in the summaries.
 */
export const BufferedAnalyticsEventSchema = z.strictObject({
  /** Chosen by the API, so storing a batch twice keeps one row per event. */
  id: z.uuid(),
  name: AnalyticsEventNameSchema,
  occurredAt: z.iso.datetime(),
  receivedAt: z.iso.datetime(),
  /** `null`: not counted as a visitor (no tab id, Do Not Track, Global Privacy Control, an API event). */
  visitorHash: VisitorHashSchema.nullable(),
  gameId: IdSchema.nullable(),
  categoryId: IdSchema.nullable(),
  device: DeviceClassSchema,
  country: AnalyticsCountrySchema.refine((country) => country !== 'OTHER'),
  trafficSource: TrafficSourceSchema,
  isSuspectedBot: z.boolean(),
  /** The event's properties after the API's checks (a search text that looks private is left out). */
  properties: z.record(z.string(), z.unknown()),
});

export type BufferedAnalyticsEvent = z.infer<typeof BufferedAnalyticsEventSchema>;

/**
 * `POST /internal/analytics/refresh-rankings`: after `compute-trending` stored new scores and badges, or the
 * final rollup added a day's plays, the worker asks the API to clear its cached game lists and homepage and
 * refresh the website (decision 0030 section 4); the worker never clears the API's caches itself.
 */
export const INTERNAL_REFRESH_GAME_RANKINGS_PATH = '/internal/analytics/refresh-rankings';

/** The website cache tags the API refreshed. */
export const RefreshedGameRankingsSchema = z.object({ tags: z.array(z.string()) });

export type RefreshedGameRankings = z.infer<typeof RefreshedGameRankingsSchema>;
