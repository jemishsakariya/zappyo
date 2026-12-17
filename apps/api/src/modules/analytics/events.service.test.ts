import type { BufferedAnalyticsEvent } from '@zappyo/validation';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import { createManualClock } from '../../common/time/clock.js';
import type { EventBuffer } from './event-buffer.js';
import {
  COLLECTING_SWITCH_TTL_MS,
  createAnalyticsEventsService,
  type AnalyticsRequestFacts,
} from './events.service.js';

const NOW = new Date('2026-12-17T12:00:00.000Z');
const GAME_ID = '0190f0f0-0000-7000-8000-0000000000a1';
const CATEGORY_ID = '0190f0f0-0000-7000-8000-0000000000c1';
const TAB_ID = 'tab-0123456789abcdefghij';
const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADLESS =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36';

const FACTS: AnalyticsRequestFacts = {
  userAgent: CHROME,
  clientHintBrands: undefined,
  countryHeader: 'DE',
  optedOut: false,
};

function event(name: string, properties: Record<string, unknown>, occurredAt = NOW) {
  return { name, occurredAt: occurredAt.toISOString(), properties };
}

const PLAY_CLICK = event('game_play_click', { gameId: GAME_ID });

function setUp({
  collecting = true,
  countsAutomatedBrowsers = false,
  hashFails = false,
}: { collecting?: boolean; countsAutomatedBrowsers?: boolean; hashFails?: boolean } = {}) {
  const pushed: BufferedAnalyticsEvent[] = [];
  const consumed: string[] = [];
  let dropped = 0;
  let settingsReads = 0;
  const buffer: EventBuffer = {
    push: async (events) => {
      pushed.push(...events);
      return Promise.resolve();
    },
    countDropped: (count) => {
      dropped += count;
    },
    droppedCount: () => dropped,
  };
  const clock = createManualClock(NOW);
  const service = createAnalyticsEventsService({
    readCollecting: async () => {
      settingsReads += 1;
      return Promise.resolve(collecting);
    },
    visitorHasher: {
      hash: async (tabId, occurredAt) =>
        hashFails
          ? Promise.reject(new Error('Redis is down'))
          : Promise.resolve(`${tabId}@${occurredAt.toISOString().slice(0, 10)}`),
    },
    buffer,
    rateLimiter: {
      consume: async (_bucket, subject) => {
        consumed.push(subject);
        return Promise.resolve();
      },
    },
    clock,
    logger: pino({ level: 'silent' }),
    countsAutomatedBrowsers,
    webOrigin: 'https://zappyo.games',
  });
  return {
    service,
    pushed,
    consumed,
    clock,
    dropped: () => dropped,
    settingsReads: () => settingsReads,
  };
}

describe('ingest', () => {
  it('buffers a valid event with what only the API decides', async () => {
    const { service, pushed } = setUp();
    const result = await service.ingest(
      {
        tabId: TAB_ID,
        entry: { referrerHost: 'www.google.com', campaignSource: null, campaignMedium: null },
        events: [PLAY_CLICK, event('category_view', { categoryId: CATEGORY_ID })],
      },
      FACTS,
    );
    expect(result).toEqual({ buffered: 2, dropped: 0 });
    expect(pushed[0]).toMatchObject({
      name: 'game_play_click',
      occurredAt: NOW.toISOString(),
      receivedAt: NOW.toISOString(),
      visitorHash: `${TAB_ID}@2026-12-17`,
      gameId: GAME_ID,
      categoryId: null,
      device: 'DESKTOP',
      country: 'DE',
      trafficSource: 'SEARCH_ENGINE',
      isSuspectedBot: false,
      properties: { gameId: GAME_ID },
    });
    expect(pushed[1]).toMatchObject({ gameId: null, categoryId: CATEGORY_ID });
    expect(pushed[0]?.id).not.toBe(pushed[1]?.id);
  });

  it('drops a bad event, an unknown name and an API-only name alone', async () => {
    const { service, pushed } = setUp();
    const result = await service.ingest(
      {
        events: [
          event('rating_set', { gameId: GAME_ID, value: 1, previousValue: null }),
          event('game_report_submitted', { gameId: GAME_ID, reason: 'NOT_LOADING' }),
          event('made_up', {}),
          event('game_play_click', { gameId: 'not-an-id' }),
          PLAY_CLICK,
        ],
      },
      FACTS,
    );
    expect(result).toEqual({ buffered: 1, dropped: 4 });
    expect(pushed.map((stored) => stored.name)).toEqual(['game_play_click']);
  });

  it('drops events older than a day or dated in the future', async () => {
    const { service, pushed } = setUp();
    const old = new Date(NOW.getTime() - 25 * 60 * 60 * 1_000);
    const future = new Date(NOW.getTime() + 10 * 60 * 1_000);
    await service.ingest(
      {
        events: [
          event('game_play_click', { gameId: GAME_ID }, old),
          event('game_play_click', { gameId: GAME_ID }, future),
          PLAY_CLICK,
        ],
      },
      FACTS,
    );
    expect(pushed).toHaveLength(1);
  });

  it('hashes each event with the salt of its own UTC day', async () => {
    const { service, pushed } = setUp();
    const yesterday = new Date('2026-12-16T23:30:00.000Z');
    await service.ingest(
      { tabId: TAB_ID, events: [event('game_play_click', { gameId: GAME_ID }, yesterday)] },
      FACTS,
    );
    expect(pushed[0]?.visitorHash).toBe(`${TAB_ID}@2026-12-16`);
  });

  it('counts no visitor without a tab id, or under Do Not Track and Global Privacy Control', async () => {
    const { service, pushed, consumed } = setUp();
    await service.ingest({ events: [PLAY_CLICK] }, FACTS);
    await service.ingest({ tabId: TAB_ID, events: [PLAY_CLICK] }, { ...FACTS, optedOut: true });
    expect(pushed.map((stored) => stored.visitorHash)).toEqual([null, null]);
    expect(consumed).toEqual([]);
  });

  it('rate limits per tab, on top of the per-address limit', async () => {
    const { service, consumed } = setUp();
    await service.ingest({ tabId: TAB_ID, events: [PLAY_CLICK] }, FACTS);
    expect(consumed).toEqual([`tab:${TAB_ID}`]);
  });

  it('drops everything from a request without plausible browser headers', async () => {
    const { service, pushed } = setUp();
    const result = await service.ingest({ events: [PLAY_CLICK] }, { ...FACTS, userAgent: 'x' });
    expect(result).toEqual({ buffered: 0, dropped: 1 });
    expect(pushed).toEqual([]);
  });

  it('flags a headless browser, unless test traffic is allowed', async () => {
    const flagged = setUp();
    await flagged.service.ingest({ events: [PLAY_CLICK] }, { ...FACTS, userAgent: HEADLESS });
    expect(flagged.pushed[0]?.isSuspectedBot).toBe(true);

    const allowed = setUp({ countsAutomatedBrowsers: true });
    await allowed.service.ingest({ events: [PLAY_CLICK] }, { ...FACTS, userAgent: HEADLESS });
    expect(allowed.pushed[0]?.isSuspectedBot).toBe(false);
  });

  it('keeps a search but leaves out a text that looks like personal data', async () => {
    const { service, pushed } = setUp();
    await service.ingest(
      {
        events: [
          event('search_performed', { query: '  Car   RACING ', resultCount: 4 }),
          event('search_performed', { query: 'me@example.com', resultCount: 0 }),
          event('search_performed', { query: '555 123 4567', resultCount: 0 }),
        ],
      },
      FACTS,
    );
    expect(pushed.map((stored) => stored.properties)).toEqual([
      { query: 'car racing', resultCount: 4 },
      { resultCount: 0 },
      { resultCount: 0 },
    ]);
  });

  it('is silent while analytics.isCollecting is off, and reads the switch again after a while', async () => {
    const { service, pushed, settingsReads, clock } = setUp({ collecting: false });
    await service.ingest({ events: [PLAY_CLICK] }, FACTS);
    await service.ingest({ events: [PLAY_CLICK] }, FACTS);
    expect(pushed).toEqual([]);
    expect(settingsReads()).toBe(1);
    clock.advance(COLLECTING_SWITCH_TTL_MS);
    await service.ingest({ events: [PLAY_CLICK] }, FACTS);
    expect(settingsReads()).toBe(2);
  });

  it('drops and counts the events when the daily salt cannot be read', async () => {
    const { service, pushed, dropped } = setUp({ hashFails: true });
    const result = await service.ingest({ tabId: TAB_ID, events: [PLAY_CLICK, PLAY_CLICK] }, FACTS);
    expect(result).toEqual({ buffered: 0, dropped: 2 });
    expect(pushed).toEqual([]);
    expect(dropped()).toBe(2);
  });
});

describe('recordApiEvent', () => {
  const context = { ip: '203.0.113.7', userAgent: CHROME, requestId: 'req-1', country: 'FR' };

  it('buffers the API’s own event with no visitor and no address', async () => {
    const { service, pushed } = setUp();
    await service.recordApiEvent(
      { name: 'rating_set', properties: { gameId: GAME_ID, value: 1, previousValue: null } },
      context,
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]).toMatchObject({
      name: 'rating_set',
      visitorHash: null,
      gameId: GAME_ID,
      device: 'DESKTOP',
      country: 'FR',
      trafficSource: 'DIRECT',
      isSuspectedBot: false,
      properties: { gameId: GAME_ID, value: 1, previousValue: null },
    });
    expect(JSON.stringify(pushed[0])).not.toContain('203.0.113.7');
  });

  it('records nothing while collection is off', async () => {
    const { service, pushed } = setUp({ collecting: false });
    await service.recordApiEvent(
      { name: 'game_report_submitted', properties: { gameId: GAME_ID, reason: 'NOT_LOADING' } },
      context,
    );
    expect(pushed).toEqual([]);
  });
});
