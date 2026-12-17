/**
 * Analytics event collection (P7-BE-02 and P7-BE-03, kyp/backend/analytics.md sections 3 to 5).
 *
 * `ingest` takes a browser batch: each event is checked alone, dated events outside the accepted window are
 * dropped, and every kept event gets what only the API decides (device, country, traffic source, visitor
 * hash, bot flag) before it is pushed onto the Redis buffer. `recordApiEvent` does the same for the events
 * the API records on its own routes (`rating_set`, `game_report_submitted`) and never fails the request.
 *
 * Nothing here touches Postgres: the switch `analytics.isCollecting` is read from the cached public settings
 * and kept in memory for a few seconds.
 */
import {
  type AnalyticsEventBatchBody,
  type AnalyticsEventProperties,
  type ApiEventName,
  type BrowserAnalyticsEvent,
  type BufferedAnalyticsEvent,
  isAcceptedEventTime,
  parseBrowserEvents,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { RequestContext } from '../../common/http/request-context.js';
import type { RateLimiter } from '../../common/rate-limit/rate-limiter.js';
import type { Clock } from '../../common/time/clock.js';
import { hasPlausibleBrowserHeaders, isSuspectedBot, type BotSignals } from './bot-rules.js';
import type { EventBuffer } from './event-buffer.js';
import { countryOf, deviceOf, isStorableSearchQuery, trafficSourceOf } from './event-enrichment.js';
import type { VisitorHasher } from './visitor-hash.js';

/** How long a process trusts the `analytics.isCollecting` it read. */
export const COLLECTING_SWITCH_TTL_MS = 15_000;

/** The request facts the rules read; routes build them with `analyticsFactsOf`. */
export interface AnalyticsRequestFacts extends BotSignals {
  /** The CDN's country header, as sent. */
  countryHeader: string | undefined;
  /** `DNT: 1` or `Sec-GPC: 1`: the events count, never as a visitor. */
  optedOut: boolean;
}

/** What happened to a batch, for logs and tests; the browser always gets `202` and no body. */
export interface IngestResult {
  buffered: number;
  dropped: number;
}

/** An event the API records itself. */
export type ApiEvent = {
  [Name in ApiEventName]: { name: Name; properties: AnalyticsEventProperties<Name> };
}[ApiEventName];

export interface AnalyticsEventsService {
  ingest(body: AnalyticsEventBatchBody, facts: AnalyticsRequestFacts): Promise<IngestResult>;
  /** Buffers an event of the API's own; never throws (a failure is logged). */
  recordApiEvent(event: ApiEvent, context: RequestContext): Promise<void>;
}

export interface AnalyticsEventsServiceDependencies {
  /** `analytics.isCollecting`, from the cached public settings. */
  readCollecting: () => Promise<boolean>;
  visitorHasher: VisitorHasher;
  buffer: EventBuffer;
  rateLimiter: RateLimiter;
  clock: Clock;
  logger: Logger;
  /** `ANALYTICS_TEST_TRAFFIC=allow` (never in production). */
  countsAutomatedBrowsers: boolean;
  /** The website's origin: a referrer from it is not a referral. */
  webOrigin: string;
}

/** The game or category an event is about, read from its properties. */
function subjectOf(properties: object): { gameId: string | null; categoryId: string | null } {
  const gameId = 'gameId' in properties ? properties.gameId : undefined;
  const categoryId = 'categoryId' in properties ? properties.categoryId : undefined;
  return {
    gameId: typeof gameId === 'string' ? gameId : null,
    categoryId: typeof categoryId === 'string' ? categoryId : null,
  };
}

/** The properties as stored: a search text that looks like personal data is left out. */
function storedPropertiesOf(event: BrowserAnalyticsEvent): Record<string, unknown> {
  if (event.name === 'search_performed' && !isStorableSearchQuery(event.properties.query)) {
    return { resultCount: event.properties.resultCount };
  }
  return { ...event.properties };
}

export function createAnalyticsEventsService({
  readCollecting,
  visitorHasher,
  buffer,
  rateLimiter,
  clock,
  logger,
  countsAutomatedBrowsers,
  webOrigin,
}: AnalyticsEventsServiceDependencies): AnalyticsEventsService {
  const ownHost = new URL(webOrigin).host;
  let collecting: { value: boolean; readAt: number } | null = null;

  /** Whether events are kept. When the settings cannot be read, nothing is (and the next call reads again). */
  async function isCollecting(): Promise<boolean> {
    const now = clock.now().getTime();
    if (collecting === null || now - collecting.readAt >= COLLECTING_SWITCH_TTL_MS) {
      try {
        collecting = { value: await readCollecting(), readAt: now };
      } catch (error) {
        logger.warn({ err: error }, 'could not read analytics.isCollecting; events dropped');
        return false;
      }
    }
    return collecting.value;
  }

  return {
    async ingest(body, facts) {
      const nothing = { buffered: 0, dropped: body.events.length };
      if (!(await isCollecting()) || !hasPlausibleBrowserHeaders(facts)) {
        return nothing;
      }
      const tabId = facts.optedOut ? undefined : body.tabId;
      if (tabId !== undefined) {
        // Per visitor, on top of the route's per-address limit (analytics.md section 5). The limiter
        // hashes the subject, so the tab id never reaches Redis.
        await rateLimiter.consume('analytics-ingest', `tab:${tabId}`);
      }

      const now = clock.now();
      const parsed = parseBrowserEvents(body.events);
      const events = parsed.accepted.filter((event) => isAcceptedEventTime(event.occurredAt, now));
      if (parsed.dropped.length > 0) {
        logger.debug({ dropped: parsed.dropped }, 'analytics events dropped as invalid');
      }

      const shared = {
        receivedAt: now.toISOString(),
        device: deviceOf(facts.userAgent),
        country: countryOf(facts.countryHeader),
        trafficSource: trafficSourceOf(body.entry, ownHost),
        isSuspectedBot: isSuspectedBot(facts, { countsAutomatedBrowsers }),
      };
      let buffered: BufferedAnalyticsEvent[];
      try {
        buffered = await Promise.all(
          events.map(async (event): Promise<BufferedAnalyticsEvent> => ({
            id: globalThis.crypto.randomUUID(),
            name: event.name,
            occurredAt: event.occurredAt,
            visitorHash:
              tabId === undefined
                ? null
                : await visitorHasher.hash(tabId, new Date(event.occurredAt)),
            ...subjectOf(event.properties),
            ...shared,
            properties: storedPropertiesOf(event),
          })),
        );
      } catch (error) {
        // The day's salt lives in Redis, like the buffer: Redis is down, so the events cannot be kept.
        buffer.countDropped(events.length, error);
        return nothing;
      }
      await buffer.push(buffered);
      return { buffered: buffered.length, dropped: body.events.length - buffered.length };
    },

    async recordApiEvent(event, context) {
      try {
        if (!(await isCollecting())) {
          return;
        }
        const signals = { userAgent: context.userAgent, clientHintBrands: undefined };
        const now = clock.now().toISOString();
        await buffer.push([
          {
            id: globalThis.crypto.randomUUID(),
            name: event.name,
            occurredAt: now,
            receivedAt: now,
            // The API's own events count, never as a visitor: the request carries no tab id.
            visitorHash: null,
            ...subjectOf(event.properties),
            device: deviceOf(context.userAgent),
            country: countryOf(context.country),
            trafficSource: 'DIRECT',
            isSuspectedBot: isSuspectedBot(signals, { countsAutomatedBrowsers }),
            properties: { ...event.properties },
          },
        ]);
      } catch (error) {
        // The user's request has already succeeded and must not fail now.
        logger.warn({ err: error, event: event.name }, 'could not record an analytics event');
      }
    },
  };
}
