import { describe, expect, it } from 'vitest';

import {
  ANALYTICS_BATCH_MAX_EVENTS,
  ANALYTICS_EVENT_NAMES,
  ANALYTICS_EVENT_PROPERTIES,
  API_EVENT_NAMES,
  AnalyticsEventBatchBodySchema,
  AnalyticsEventSchema,
  AnalyticsTabIdSchema,
  BROWSER_EVENT_NAMES,
  BrowserAnalyticsEventSchema,
  isAcceptedEventTime,
  normaliseSearchQuery,
  PageViewPropertiesSchema,
  parseBrowserEvents,
  SearchPerformedPropertiesSchema,
} from './events.schemas.js';

const GAME_ID = '0190f0f0-0000-7000-8000-00000000000a';
const BUILD_ID = '0190f0f0-0000-7000-8000-00000000000b';
const AT = '2026-12-17T10:00:00.000Z';

/** One valid example of every event. */
const EXAMPLES = {
  page_view: { path: '/games/car-racing', pageType: 'GAME', referrerHost: null, gameId: GAME_ID },
  category_view: { categoryId: GAME_ID },
  game_player_load: { gameId: GAME_ID },
  game_play_click: { gameId: GAME_ID },
  game_launch_attempt: { gameId: GAME_ID, buildId: BUILD_ID, adapter: 'hosted-html5' },
  game_load_success: { gameId: GAME_ID, buildId: BUILD_ID, loadMs: 1_250, signal: 'SDK_READY' },
  game_load_failure: { gameId: GAME_ID, buildId: null, reason: 'TIMEOUT' },
  game_session_end: { gameId: GAME_ID, durationSeconds: 300 },
  game_started: { gameId: GAME_ID },
  game_over: { gameId: GAME_ID },
  favorite_added: { gameId: GAME_ID },
  favorite_removed: { gameId: GAME_ID },
  rating_set: { gameId: GAME_ID, value: -1, previousValue: 1 },
  search_performed: { query: 'car', resultCount: 12 },
  ad_slot_rendered: { placementKey: 'home_leaderboard', filled: false },
  game_report_submitted: { gameId: GAME_ID, reason: 'NOT_LOADING' },
} as const;

function event(name: string, properties: unknown = {}): Record<string, unknown> {
  return { name, occurredAt: AT, properties };
}

describe('event names', () => {
  it('are exactly the list of decision 0030, with no game_completed and no web vitals', () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(16);
    expect(ANALYTICS_EVENT_NAMES).not.toContain('game_completed');
    expect(Object.keys(ANALYTICS_EVENT_PROPERTIES)).toEqual([...ANALYTICS_EVENT_NAMES]);
  });

  it('split into the browser list and the API list, each event in exactly one', () => {
    expect([...API_EVENT_NAMES]).toEqual(['rating_set', 'game_report_submitted']);
    expect([...BROWSER_EVENT_NAMES, ...API_EVENT_NAMES].sort()).toEqual(
      [...ANALYTICS_EVENT_NAMES].sort(),
    );
  });
});

describe('event schemas', () => {
  it.each(Object.entries(EXAMPLES))('%s accepts a valid example', (name, properties) => {
    expect(AnalyticsEventSchema.safeParse(event(name, properties)).success).toBe(true);
  });

  it.each(Object.entries(EXAMPLES))('%s refuses an extra property', (name, properties) => {
    expect(
      AnalyticsEventSchema.safeParse(event(name, { ...properties, email: 'a@zappyo.test' }))
        .success,
    ).toBe(false);
  });

  it('refuses an unknown event name and a missing time', () => {
    expect(AnalyticsEventSchema.safeParse(event('game_completed', {})).success).toBe(false);
    expect(
      AnalyticsEventSchema.safeParse({ name: 'game_over', properties: { gameId: GAME_ID } })
        .success,
    ).toBe(false);
  });

  it('keeps API-only events out of what the browser may send', () => {
    expect(
      BrowserAnalyticsEventSchema.safeParse(event('rating_set', EXAMPLES.rating_set)).success,
    ).toBe(false);
    expect(
      BrowserAnalyticsEventSchema.safeParse(
        event('game_report_submitted', EXAMPLES.game_report_submitted),
      ).success,
    ).toBe(false);
  });

  it('page_view keeps the path only: no query string, no fragment, no full address', () => {
    const view = { pageType: 'HOME', referrerHost: 'www.google.com' };
    expect(PageViewPropertiesSchema.safeParse({ ...view, path: '/' }).success).toBe(true);
    for (const path of ['/search?q=car', '/games/x#top', 'https://zappyo.games/', 'games']) {
      expect(PageViewPropertiesSchema.safeParse({ ...view, path }).success).toBe(false);
    }
    expect(
      PageViewPropertiesSchema.safeParse({
        ...view,
        path: '/',
        referrerHost: 'https://www.google.com/search?q=x',
      }).success,
    ).toBe(false);
  });

  it('refuses ids that are not ids and implausible numbers', () => {
    expect(
      AnalyticsEventSchema.safeParse(event('game_over', { gameId: 'car-racing' })).success,
    ).toBe(false);
    expect(
      AnalyticsEventSchema.safeParse(
        event('game_load_success', { ...EXAMPLES.game_load_success, loadMs: -1 }),
      ).success,
    ).toBe(false);
    expect(
      AnalyticsEventSchema.safeParse(
        event('game_session_end', { gameId: GAME_ID, durationSeconds: 2 * 24 * 60 * 60 }),
      ).success,
    ).toBe(false);
  });
});

describe('search queries', () => {
  it('are trimmed, lower-cased, spaces collapsed and capped at 100 characters', () => {
    expect(normaliseSearchQuery('  Car   RACING\t3D ')).toBe('car racing 3d');
    expect(normaliseSearchQuery('a'.repeat(150))).toHaveLength(100);
    expect(SearchPerformedPropertiesSchema.parse({ query: ' Puzzle ', resultCount: 0 })).toEqual({
      query: 'puzzle',
      resultCount: 0,
    });
  });

  it('refuses an empty search', () => {
    expect(
      SearchPerformedPropertiesSchema.safeParse({ query: '   ', resultCount: 3 }).success,
    ).toBe(false);
  });
});

describe('event times', () => {
  const now = new Date(AT);
  it('keeps events up to 24 hours old and a few minutes ahead, drops the rest', () => {
    expect(isAcceptedEventTime('2026-12-16T10:00:00.000Z', now)).toBe(true);
    expect(isAcceptedEventTime('2026-12-16T09:59:59.000Z', now)).toBe(false);
    expect(isAcceptedEventTime('2026-12-17T10:04:00.000Z', now)).toBe(true);
    expect(isAcceptedEventTime('2026-12-17T10:06:00.000Z', now)).toBe(false);
  });
});

describe('AnalyticsEventBatchBodySchema', () => {
  const one = [event('game_over', { gameId: GAME_ID })];

  it('takes 1 to 20 events, with or without a tab id', () => {
    expect(AnalyticsEventBatchBodySchema.safeParse({ events: one }).success).toBe(true);
    expect(
      AnalyticsEventBatchBodySchema.safeParse({
        tabId: crypto.randomUUID(),
        entry: {
          referrerHost: 'www.bing.com',
          campaignSource: 'News Letter',
          campaignMedium: null,
        },
        events: Array.from({ length: ANALYTICS_BATCH_MAX_EVENTS }, () => one[0]),
      }).success,
    ).toBe(true);
    expect(AnalyticsEventBatchBodySchema.safeParse({ events: [] }).success).toBe(false);
    expect(
      AnalyticsEventBatchBodySchema.safeParse({
        events: Array.from({ length: ANALYTICS_BATCH_MAX_EVENTS + 1 }, () => one[0]),
      }).success,
    ).toBe(false);
  });

  it('normalises campaign values and refuses unknown envelope fields', () => {
    const parsed = AnalyticsEventBatchBodySchema.parse({
      entry: { referrerHost: null, campaignSource: ' News Letter! ', campaignMedium: 'email' },
      events: one,
    });
    expect(parsed.entry?.campaignSource).toBe('news-letter-');
    expect(AnalyticsEventBatchBodySchema.safeParse({ events: one, ip: '10.0.0.1' }).success).toBe(
      false,
    );
  });

  it('accepts only tab ids of 22 to 36 URL-safe characters', () => {
    expect(AnalyticsTabIdSchema.safeParse('a'.repeat(22)).success).toBe(true);
    expect(AnalyticsTabIdSchema.safeParse(crypto.randomUUID()).success).toBe(true);
    expect(AnalyticsTabIdSchema.safeParse('a'.repeat(21)).success).toBe(false);
    expect(AnalyticsTabIdSchema.safeParse('a'.repeat(37)).success).toBe(false);
    expect(AnalyticsTabIdSchema.safeParse(`${'a'.repeat(21)}=`).success).toBe(false);
  });
});

describe('parseBrowserEvents', () => {
  it('keeps the good events of a mixed batch and says why each other one was dropped', () => {
    const parsed = parseBrowserEvents([
      event('game_play_click', { gameId: GAME_ID }),
      event('game_completed', { gameId: GAME_ID }),
      event('rating_set', EXAMPLES.rating_set),
      event('game_play_click', { gameId: 'nope' }),
      'not an event',
      event('search_performed', { query: 'Car', resultCount: 1 }),
    ]);
    expect(parsed.accepted.map((accepted) => accepted.name)).toEqual([
      'game_play_click',
      'search_performed',
    ]);
    expect(parsed.dropped).toEqual([
      { index: 1, problem: 'UNKNOWN_NAME' },
      { index: 2, problem: 'NOT_FROM_BROWSER' },
      { index: 3, problem: 'INVALID' },
      { index: 4, problem: 'UNKNOWN_NAME' },
    ]);
  });
});
