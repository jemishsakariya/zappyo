/**
 * P7-BE-02 and P7-BE-03 against the real app, database and Redis: `POST /v1/analytics/events` answers `202`
 * at once and only fills the Redis buffer, drops a bad event alone, is rate limited, keeps answering `202`
 * while Redis is down (counting what it dropped) and is silent while `analytics.isCollecting` is off. The
 * rating and report endpoints record their own events in the same buffer.
 */
import { seedSettings } from '@zappyo/database/seed';
import { createQueryCountingClient, type QueryCountingClient } from '@zappyo/database/testing';
import {
  BufferedAnalyticsEventSchema,
  ErrorBodySchema,
  SETTINGS_DEFAULTS,
  type BufferedAnalyticsEvent,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { buildTestApp, TEST_WEB_ORIGIN, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/games.js';
import { createAdminUser } from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TAB_ID = 'tab-0123456789abcdefghij';
const HEADERS = { origin: TEST_WEB_ORIGIN, 'user-agent': CHROME, 'cf-ipcountry': 'NL' };

let counting: QueryCountingClient;
let testApp: TestApp;
let game: { id: string; slug: string };

beforeAll(async () => {
  await database.client.siteSetting.deleteMany();
  await seedSettings(database.client);
  counting = createQueryCountingClient(database.url);
  testApp = await buildTestApp({ database: counting.client, redis });
  const admin = await createAdminUser(database.client);
  const category = await database.client.category.create({
    data: { slug: 'arcade', name: 'Arcade' },
  });
  game = await createReadyGame(database.client, { adminUserId: admin.id, categoryId: category.id });
  await database.client.game.update({
    where: { id: game.id },
    data: { status: 'PUBLISHED', publishedAt: new Date() },
  });
});

beforeEach(async () => {
  await redis.client.del(redis.keys.key('analytics', 'buffer'));
});

afterAll(async () => {
  await testApp.close();
  await counting.client.$disconnect();
});

function playClick(gameId: string, occurredAt = new Date()) {
  return {
    name: 'game_play_click',
    occurredAt: occurredAt.toISOString(),
    properties: { gameId },
  };
}

function send(app: TestApp, payload: object, headers: Record<string, string> = HEADERS) {
  return app.app.inject({ method: 'POST', url: '/v1/analytics/events', headers, payload });
}

async function buffered(): Promise<BufferedAnalyticsEvent[]> {
  const items = await redis.client.lrange(redis.keys.key('analytics', 'buffer'), 0, -1);
  return items.map((item) => BufferedAnalyticsEventSchema.parse(JSON.parse(item)));
}

describe('POST /v1/analytics/events', () => {
  it('answers 202 with no body and only fills the Redis buffer: no database query', async () => {
    // The first request reads the settings into Redis; every later one finds them there.
    await send(testApp, { events: [playClick(game.id)] });
    await redis.client.del(redis.keys.key('analytics', 'buffer'));
    counting.reset();

    const response = await send(testApp, {
      tabId: TAB_ID,
      entry: { referrerHost: 'www.reddit.com', campaignSource: null, campaignMedium: null },
      events: [playClick(game.id), playClick(game.id)],
    });

    expect(response.statusCode, response.body).toBe(202);
    expect(response.body).toBe('');
    expect(counting.count()).toBe(0);
    const events = await buffered();
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      name: 'game_play_click',
      gameId: game.id,
      device: 'DESKTOP',
      country: 'NL',
      trafficSource: 'SOCIAL',
      isSuspectedBot: false,
    });
    expect(events[0]?.visitorHash).toMatch(/^[0-9a-f]{64}$/);
    expect(events[1]?.visitorHash).toBe(events[0]?.visitorHash);
    expect(JSON.stringify(events)).not.toContain(TAB_ID);
    expect(await database.client.$queryRaw`SELECT 1 FROM analytics.analytics_events`).toEqual([]);
  });

  it('drops a bad event alone, and refuses the events only the API records', async () => {
    const response = await send(testApp, {
      events: [
        { name: 'rating_set', occurredAt: new Date().toISOString(), properties: {} },
        { name: 'not_an_event', occurredAt: new Date().toISOString(), properties: {} },
        playClick('not-an-id'),
        playClick(game.id),
      ],
    });
    expect(response.statusCode, response.body).toBe(202);
    expect((await buffered()).map((event) => event.name)).toEqual(['game_play_click']);
  });

  it('answers 400 for a bad envelope', async () => {
    const tooMany = Array.from({ length: 21 }, () => playClick(game.id));
    for (const payload of [{ events: [] }, { events: tooMany }, { events: [1], extra: true }]) {
      const response = await send(testApp, payload);
      expect(response.statusCode, response.body).toBe(400);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('counts a request without a tab id, under Do Not Track, not as a visitor', async () => {
    await send(testApp, { tabId: TAB_ID, events: [playClick(game.id)] }, { ...HEADERS, dnt: '1' });
    expect((await buffered())[0]?.visitorHash).toBeNull();
  });

  it('keeps the events of a crawler and of a headless browser, flagged as suspected bots', async () => {
    const crawler = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
    const headless = CHROME.replace('Chrome/', 'HeadlessChrome/');
    for (const userAgent of [crawler, headless]) {
      const response = await send(
        testApp,
        { tabId: TAB_ID, events: [playClick(game.id)] },
        { ...HEADERS, 'user-agent': userAgent },
      );
      expect(response.statusCode, response.body).toBe(202);
    }
    expect((await buffered()).map((event) => event.isSuspectedBot)).toEqual([true, true]);
  });

  it('is rate limited per address with the analytics-ingest bucket', async () => {
    const limited = await buildTestApp({
      database: database.client,
      redis,
      rateLimits: {
        ...DEFAULT_RATE_LIMITS,
        'analytics-ingest': { limit: 2, windowSeconds: 60, failClosed: false },
      },
    });
    try {
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const response = await limited.app.inject({
          method: 'POST',
          url: '/v1/analytics/events',
          headers: HEADERS,
          remoteAddress: '198.51.100.20',
          payload: { events: [playClick(game.id)] },
        });
        statuses.push(response.statusCode);
      }
      expect(statuses).toEqual([202, 202, 429]);
    } finally {
      await limited.close();
    }
  });

  it('keeps answering 202 while Redis is down, and counts the dropped events', async () => {
    const withoutRedis = await buildTestApp({ database: database.client });
    try {
      const response = await send(withoutRedis, {
        tabId: TAB_ID,
        events: [playClick(game.id), playClick(game.id)],
      });
      expect(response.statusCode, response.body).toBe(202);
      const second = await send(withoutRedis, { events: [playClick(game.id)] });
      expect(second.statusCode, second.body).toBe(202);
      const warning = withoutRedis.logLines.find(
        (line) => line.msg === 'analytics events dropped: the buffer could not be reached',
      );
      expect(warning).toMatchObject({ level: 'warn', droppedEvents: 2 });
    } finally {
      await withoutRedis.close();
    }
  });

  it('is silent while analytics.isCollecting is off', async () => {
    await database.client.siteSetting.update({
      where: { groupKey: 'analytics' },
      data: { value: { ...SETTINGS_DEFAULTS.analytics, isCollecting: false } },
    });
    await redis.flush();
    const switchedOff = await buildTestApp({ database: database.client, redis });
    try {
      const response = await send(switchedOff, { events: [playClick(game.id)] });
      expect(response.statusCode, response.body).toBe(202);
      expect(await buffered()).toEqual([]);
    } finally {
      await switchedOff.close();
      await database.client.siteSetting.update({
        where: { groupKey: 'analytics' },
        data: { value: SETTINGS_DEFAULTS.analytics },
      });
      await redis.flush();
    }
  });
});

describe('the events the API records itself', () => {
  it('records rating_set with the vote before and after', async () => {
    const vote = (value: number) =>
      testApp.app.inject({
        method: 'PUT',
        url: `/v1/games/${game.slug}/rating`,
        headers: HEADERS,
        payload: { value },
      });
    const first = await vote(1);
    expect(first.statusCode, first.body).toBe(200);
    const cookie = first.cookies.map((item) => `${item.name}=${item.value}`).join('; ');
    const changed = await testApp.app.inject({
      method: 'PUT',
      url: `/v1/games/${game.slug}/rating`,
      headers: { ...HEADERS, cookie },
      payload: { value: -1 },
    });
    expect(changed.statusCode, changed.body).toBe(200);
    const removed = await testApp.app.inject({
      method: 'DELETE',
      url: `/v1/games/${game.slug}/rating`,
      headers: { ...HEADERS, cookie },
    });
    expect(removed.statusCode, removed.body).toBe(200);

    const events = await buffered();
    expect(events.map((event) => event.properties)).toEqual([
      { gameId: game.id, value: 1, previousValue: null },
      { gameId: game.id, value: -1, previousValue: 1 },
      { gameId: game.id, value: null, previousValue: -1 },
    ]);
    expect(events[0]).toMatchObject({ name: 'rating_set', visitorHash: null, country: 'NL' });
  });

  it('records game_report_submitted once the report is saved', async () => {
    const response = await testApp.app.inject({
      method: 'POST',
      url: `/v1/games/${game.slug}/reports`,
      headers: { ...HEADERS, 'idempotency-key': 'b3a1c2d4-0000-4000-8000-000000000001' },
      payload: { reason: 'NOT_LOADING', botCheckToken: 'XXXX.DUMMY.TOKEN.XXXX' },
    });
    expect(response.statusCode, response.body).toBe(201);
    expect(await buffered()).toMatchObject([
      {
        name: 'game_report_submitted',
        gameId: game.id,
        properties: { gameId: game.id, reason: 'NOT_LOADING' },
      },
    ]);
  });
});
