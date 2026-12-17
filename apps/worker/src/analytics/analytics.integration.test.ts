/**
 * The analytics jobs against a real database and Redis (P7-BE-01, P7-BE-04 to P7-BE-06, P7-BE-12): the flush
 * job, the day partitions, the rollup and its final run, the scores and badges, and the purge of old days.
 * The describe blocks share one database, so each uses days of its own.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';

import { createDatabaseClient, sql, type DatabaseClient } from '@zappyo/database';
import {
  analyticsBufferKeyOf,
  SETTINGS_DEFAULTS,
  type AnalyticsEventName,
  type BufferedAnalyticsEvent,
} from '@zappyo/validation';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
  type CapturedLogger,
} from '#test/helpers/test-worker.js';

import type { JobDefinition, JobServices } from '../common/define-job.js';
import type { InternalApi } from '../common/internal-api.js';
import { createAnalyticsBuffer } from './analytics-buffer.js';
import { computeTrendingJob } from './compute-trending.job.js';
import { MAX_LOADS_PER_VISITOR_PER_GAME, rollUpDay } from './daily-rollup.js';
import { createEventPartitions, eventPartitionDays } from './event-partitions.js';
import { FLUSH_BATCH_SIZE, flushEventBufferJob, storeEvents } from './flush-event-buffer.job.js';
import { purgeOldAnalyticsEventsJob } from './purge-old-analytics-events.job.js';
import {
  finaliseDailyStatisticsJob,
  rollupDailyStatisticsJob,
} from './rollup-daily-statistics.job.js';

const database = useTestDatabase();
const redis = new Redis(inject('redisUrl'), { lazyConnect: true, maxRetriesPerRequest: 1 });
const bufferKey = analyticsBufferKeyOf('test', `w${randomBytes(6).toString('hex')}`);
const analyticsBuffer = createAnalyticsBuffer({ redis, key: bufferKey });

const VISITOR_1 = '1'.repeat(64);
const VISITOR_2 = '2'.repeat(64);
const VISITOR_3 = '3'.repeat(64);

afterAll(async () => {
  await redis.del(bufferKey);
  redis.disconnect();
});

/** An internal API that only answers the rankings refresh, and counts the calls. */
function rankingsApi(): { api: InternalApi; refreshes: () => number } {
  let calls = 0;
  return {
    api: {
      ...unusedInternalApi(),
      refreshGameRankings: () => {
        calls += 1;
        return Promise.resolve({ tags: ['games', 'home'] });
      },
    },
    refreshes: () => calls,
  };
}

interface RunOptions {
  now: Date;
  payload?: unknown;
  internalApi?: InternalApi;
  client?: DatabaseClient;
}

/** Runs a job once, as the worker does; returns its log lines. */
async function run(
  job: JobDefinition,
  { now, payload = {}, internalApi = unusedInternalApi(), client }: RunOptions,
): Promise<CapturedLogger['lines']> {
  const captured = captureLogger();
  const services: JobServices = {
    logger: captured.logger,
    database: client ?? database.client,
    email: captureEmails().transport,
    storage: unusedStorage(),
    clamav: unusedClamav(),
    tempDir: tmpdir(),
    internalApi,
    website: null,
    analyticsBuffer,
    now: () => now,
  };
  await job.run(
    { id: '1', name: job.spec.name, data: { payload, requestId: null }, attemptsMade: 0 },
    services,
    new AbortController().signal,
  );
  return captured.lines;
}

function lineOf(
  lines: CapturedLogger['lines'],
  message: string,
): Record<string, unknown> | undefined {
  return lines.find((line) => line.msg === message);
}

function event(
  name: AnalyticsEventName,
  occurredAt: string,
  change: Partial<BufferedAnalyticsEvent> = {},
): BufferedAnalyticsEvent {
  return {
    id: randomUUID(),
    name,
    occurredAt,
    receivedAt: occurredAt,
    visitorHash: null,
    gameId: null,
    categoryId: null,
    device: 'DESKTOP',
    country: 'UNKNOWN',
    trafficSource: 'DIRECT',
    isSuspectedBot: false,
    properties: {},
    ...change,
  };
}

async function storedEventIds(): Promise<string[]> {
  const rows = await database.client.$queryRaw<Array<{ id: string }>>(sql`
    SELECT id::text AS id FROM analytics.analytics_events ORDER BY id`);
  return rows.map((row) => row.id);
}

async function createCategory(): Promise<string> {
  const slug = `analytics-${randomBytes(4).toString('hex')}`;
  const category = await database.client.category.create({ data: { slug, name: slug } });
  return category.id;
}

async function createGame(
  categoryId: string,
  change: { published?: boolean; trendingScore?: number; hasHotBadge?: boolean } = {},
): Promise<string> {
  const { published = true, ...scores } = change;
  const game = await database.client.game.create({
    data: {
      gameKey: `g${randomBytes(5).toString('hex')}`,
      slug: `game-${randomBytes(5).toString('hex')}`,
      title: 'Analytics game',
      integrationMethod: 'EXTERNAL_URL',
      externalUrl: 'https://games.example.com/play',
      primaryCategoryId: categoryId,
      ...(published ? { status: 'PUBLISHED', publishedAt: new Date('2026-01-01T00:00:00Z') } : {}),
      ...scores,
    },
  });
  return game.id;
}

describe('flush-event-buffer', () => {
  const NOW = new Date('2027-01-10T12:00:00Z');
  const first = event('page_view', '2027-01-10T11:59:00.000Z', { visitorHash: VISITOR_1 });
  const second = event('search_performed', '2027-01-11T00:00:01.000Z', {
    properties: { query: 'puzzle', resultCount: 0 },
  });

  it('stores the valid events, creating their day partitions, and drops the invalid records alone', async () => {
    await redis.rpush(
      bufferKey,
      JSON.stringify(first),
      'not json',
      JSON.stringify({ ...second, id: 'not-an-id' }),
      JSON.stringify(second),
    );
    const lines = await run(flushEventBufferJob, { now: NOW });

    expect(lineOf(lines, 'analytics events stored')?.stored).toBe(2);
    expect(lineOf(lines, 'invalid analytics records dropped')?.invalid).toBe(2);
    expect(await redis.llen(bufferKey)).toBe(0);
    expect(await storedEventIds()).toEqual([first.id, second.id].sort());
    expect(await eventPartitionDays(database.client)).toEqual(
      expect.arrayContaining(['2027-01-10', '2027-01-11']),
    );
  });

  it('stores an event once, even when its batch comes back', async () => {
    await redis.rpush(bufferKey, JSON.stringify(first));
    const lines = await run(flushEventBufferJob, { now: NOW });
    expect(lineOf(lines, 'analytics events stored')?.stored).toBe(0);
    expect(await storedEventIds()).toHaveLength(2);
  });

  it('puts a batch it cannot store back at the head, in its order, and fails to be retried', async () => {
    const third = event('page_view', '2027-01-10T11:00:00.000Z');
    const fourth = event('page_view', '2027-01-10T11:01:00.000Z');
    const waiting = event('page_view', '2027-01-10T11:02:00.000Z');
    await redis.rpush(bufferKey, JSON.stringify(third), 'junk', JSON.stringify(fourth));
    const broken = createDatabaseClient({
      url: 'postgresql://nobody:nothing@127.0.0.1:1/nowhere',
      poolMax: 1,
    });
    try {
      await expect(run(flushEventBufferJob, { now: NOW, client: broken })).rejects.toThrow();
    } finally {
      await broken.$disconnect();
    }
    // An event the API pushed meanwhile stays behind the batch.
    await redis.rpush(bufferKey, JSON.stringify(waiting));
    expect(await redis.lrange(bufferKey, 0, -1)).toEqual([
      JSON.stringify(third),
      JSON.stringify(fourth),
      JSON.stringify(waiting),
    ]);

    const lines = await run(flushEventBufferJob, { now: NOW });
    expect(lineOf(lines, 'analytics events stored')?.stored).toBe(3);
    expect(await redis.llen(bufferKey)).toBe(0);
  });

  it('drains a backlog of several batches, and two runs at once never store an event twice', async () => {
    const before = (await storedEventIds()).length;
    const backlog = Array.from({ length: 2 * FLUSH_BATCH_SIZE + 500 }, (_, index) =>
      JSON.stringify(
        event('page_view', new Date(Date.parse('2027-01-10T10:00:00Z') + index).toISOString()),
      ),
    );
    await redis.rpush(bufferKey, ...backlog);

    const [first, second] = await Promise.all([
      run(flushEventBufferJob, { now: NOW }),
      run(flushEventBufferJob, { now: NOW }),
    ]);
    const stored = [first, second].reduce(
      (sum, lines) => sum + Number(lineOf(lines, 'analytics events stored')?.stored),
      0,
    );
    expect(stored).toBe(backlog.length);
    expect(await redis.llen(bufferKey)).toBe(0);
    expect(await storedEventIds()).toHaveLength(before + backlog.length);
  });
});

describe('the day partitions', () => {
  it('creates the missing days ahead and nothing on a second call', async () => {
    expect(await createEventPartitions(database.client, '2027-05-01', 8)).toBe(8);
    expect(await createEventPartitions(database.client, '2027-05-01', 8)).toBe(0);
    expect(await createEventPartitions(database.client, '2027-05-05', 8)).toBe(4);
    const days = await eventPartitionDays(database.client);
    expect(days.filter((day) => day.startsWith('2027-05'))).toEqual([
      '2027-05-01',
      '2027-05-02',
      '2027-05-03',
      '2027-05-04',
      '2027-05-05',
      '2027-05-06',
      '2027-05-07',
      '2027-05-08',
      '2027-05-09',
      '2027-05-10',
      '2027-05-11',
      '2027-05-12',
    ]);
  });
});

describe('the daily rollup and its final run', () => {
  const DAY = '2026-11-02';
  const NEXT_DAY = '2026-11-03';
  const NOW = new Date('2026-11-10T12:00:00Z');
  let gameId = '';
  let categoryId = '';

  async function playsCount(): Promise<bigint> {
    const game = await database.client.game.findUniqueOrThrow({
      where: { id: gameId },
      select: { playsCount: true },
    });
    return game.playsCount;
  }

  async function gameRows(date: string): Promise<unknown[]> {
    return database.client.gameDailyStatistic.findMany({
      where: { statDate: new Date(`${date}T00:00:00.000Z`) },
      select: {
        gameId: true,
        device: true,
        country: true,
        trafficSource: true,
        pageViews: true,
        uniqueVisitors: true,
        loadedVisitors: true,
        successfulLoads: true,
        successfulLoadsSdkReady: true,
        loadTimeMsSum: true,
        loadTimeCount: true,
        likes: true,
        dislikes: true,
      },
    });
  }

  beforeAll(async () => {
    categoryId = await createCategory();
    gameId = await createGame(categoryId);
    const at = (time: string) => `${DAY}T${time}.000Z`;
    const load = (
      visitorHash: string,
      loadMs: number,
      change: Partial<BufferedAnalyticsEvent> = {},
    ) =>
      event('game_load_success', at('10:00:00'), {
        visitorHash,
        gameId,
        country: 'DE',
        properties: { signal: loadMs === 100 ? 'SDK_READY' : 'FIRST_INTERACTION', loadMs },
        ...change,
      });
    const events: BufferedAnalyticsEvent[] = [
      // Visitor 1 loads the game 12 times: 10 count. Visitor 2 twice. A bot once: never counted.
      ...Array.from({ length: 12 }, () => load(VISITOR_1, 100)),
      load(VISITOR_2, 300),
      load(VISITOR_2, 300),
      load(VISITOR_3, 100, { isSuspectedBot: true }),
      event('page_view', at('09:59:00'), { visitorHash: VISITOR_1, gameId, country: 'DE' }),
      event('page_view', at('09:59:30'), { visitorHash: VISITOR_2, gameId, country: 'DE' }),
      event('rating_set', at('10:05:00'), {
        gameId,
        country: 'US',
        properties: { value: 1, previousValue: null },
      }),
      event('rating_set', at('10:06:00'), {
        gameId,
        country: 'US',
        properties: { value: -1, previousValue: 1 },
      }),
      event('category_view', at('09:00:00'), { visitorHash: VISITOR_1, categoryId, country: 'DE' }),
      event('search_performed', at('09:01:00'), {
        visitorHash: VISITOR_1,
        country: 'DE',
        properties: { query: 'space puzzle', resultCount: 0 },
      }),
      // France has 20 events: kept on its own. Germany (18) and the United States (2) have fewer: OTHER.
      ...Array.from({ length: 20 }, () =>
        event('page_view', at('08:00:00'), { visitorHash: VISITOR_3, country: 'FR' }),
      ),
      // The next day: not part of this day's rows.
      event('game_load_success', `${NEXT_DAY}T00:00:00.000Z`, { visitorHash: VISITOR_1, gameId }),
    ];
    await storeEvents(database.client, events);
  });

  const expectedGameRow = {
    device: 'DESKTOP',
    country: 'OTHER',
    trafficSource: 'DIRECT',
    pageViews: 2,
    uniqueVisitors: 2,
    loadedVisitors: 2,
    successfulLoads: MAX_LOADS_PER_VISITOR_PER_GAME + 2,
    successfulLoadsSdkReady: MAX_LOADS_PER_VISITOR_PER_GAME,
    loadTimeMsSum: BigInt(12 * 100 + 2 * 300),
    loadTimeCount: 14,
    likes: 1,
    dislikes: 1,
  };

  it('builds the day’s rows without bots, with small countries as OTHER and loads capped per visitor', async () => {
    const lines = await run(rollupDailyStatisticsJob, { now: NOW, payload: { date: DAY } });
    expect(lineOf(lines, 'daily statistics rebuilt')).toMatchObject({
      date: DAY,
      finalized: false,
    });
    expect(await gameRows(DAY)).toEqual([{ gameId, ...expectedGameRow }]);

    const site = await database.client.siteDailyStatistic.findMany({
      where: { statDate: new Date(`${DAY}T00:00:00.000Z`) },
      select: { country: true, pageViews: true, searches: true, zeroResultSearches: true },
      orderBy: { country: 'asc' },
    });
    expect(site).toEqual([
      { country: 'FR', pageViews: 20, searches: 0, zeroResultSearches: 0 },
      { country: 'OTHER', pageViews: 2, searches: 1, zeroResultSearches: 1 },
    ]);
    const categories = await database.client.categoryDailyStatistic.findMany({
      where: { statDate: new Date(`${DAY}T00:00:00.000Z`) },
      select: { categoryId: true, categoryViews: true, uniqueVisitors: true },
    });
    expect(categories).toEqual([{ categoryId, categoryViews: 1, uniqueVisitors: 1 }]);
    const searches = await database.client.searchQueryDailyStatistic.findMany({
      where: { statDate: new Date(`${DAY}T00:00:00.000Z`) },
      select: { normalizedQuery: true, searches: true, zeroResultSearches: true },
    });
    expect(searches).toEqual([
      { normalizedQuery: 'space puzzle', searches: 1, zeroResultSearches: 1 },
    ]);
    expect(await playsCount()).toBe(0n);
  });

  it('can run again and again: the same rows, and no plays added', async () => {
    await run(rollupDailyStatisticsJob, { now: NOW, payload: { date: DAY } });
    await run(rollupDailyStatisticsJob, { now: NOW, payload: { date: DAY } });
    expect(await gameRows(DAY)).toEqual([{ gameId, ...expectedGameRow }]);
    expect(await playsCount()).toBe(0n);
  });

  it('adds the day’s plays once on the final run, however often it runs after', async () => {
    const rankings = rankingsApi();
    const lines = await run(finaliseDailyStatisticsJob, {
      now: NOW,
      payload: { date: DAY },
      internalApi: rankings.api,
    });
    expect(lineOf(lines, 'daily statistics finalised')).toMatchObject({
      date: DAY,
      finalized: true,
      playsAdded: 12,
    });
    expect(await playsCount()).toBe(12n);
    expect(rankings.refreshes()).toBe(1);

    await run(finaliseDailyStatisticsJob, {
      now: NOW,
      payload: { date: DAY },
      internalApi: rankings.api,
    });
    await run(rollupDailyStatisticsJob, { now: NOW, payload: { date: DAY } });
    await rollUpDay(database.client, DAY, { isFinal: true, now: NOW });
    expect(await playsCount()).toBe(12n);
    expect(await gameRows(DAY)).toEqual([{ gameId, ...expectedGameRow }]);
    const marker = await database.client.analyticsRollupDay.findUniqueOrThrow({
      where: { statDate: new Date(`${DAY}T00:00:00.000Z`) },
    });
    expect(marker.finalizedAt).toEqual(NOW);
  });

  it('catches up on the earlier days not final yet, and never finalises a day that has not ended', async () => {
    const rankings = rankingsApi();
    const lines = await run(finaliseDailyStatisticsJob, {
      now: new Date(`${NEXT_DAY}T12:00:00Z`),
      payload: { date: NEXT_DAY },
      internalApi: rankings.api,
    });
    expect(lineOf(lines, 'a day is finalised only once it has ended; nothing done')).toBeDefined();
    expect(rankings.refreshes()).toBe(0);
    expect(await playsCount()).toBe(12n);

    const catchUp = await run(finaliseDailyStatisticsJob, {
      now: NOW,
      internalApi: rankings.api,
    });
    const finalised = catchUp.filter((line) => line.msg === 'daily statistics finalised');
    expect(finalised.map((line) => line.date)).toContain(NEXT_DAY);
    expect(finalised.map((line) => line.date)).not.toContain(DAY);
    expect(await playsCount()).toBe(13n);
    expect(rankings.refreshes()).toBe(1);
  });
});

describe('compute-trending', () => {
  const NOW = new Date('2026-11-20T12:00:00Z');

  it('stores the scores, gives HOT and TOP, clears games that are not public, and refreshes the lists', async () => {
    await database.client.siteSetting.upsert({
      where: { groupKey: 'analytics' },
      create: {
        groupKey: 'analytics',
        value: { ...SETTINGS_DEFAULTS.analytics, hotBadgeTopCount: 1, topBadgeTopCount: 1 },
      },
      update: {
        value: { ...SETTINGS_DEFAULTS.analytics, hotBadgeTopCount: 1, topBadgeTopCount: 1 },
      },
    });
    const categoryId = await createCategory();
    const trending = await createGame(categoryId);
    const popular = await createGame(categoryId);
    const quiet = await createGame(categoryId);
    const draft = await createGame(categoryId, {
      published: false,
      trendingScore: 50,
      hasHotBadge: true,
    });
    const day = (gameId: string, date: string, uniqueVisitors: number, loadedVisitors: number) => ({
      statDate: new Date(`${date}T00:00:00.000Z`),
      gameId,
      device: 'DESKTOP' as const,
      country: 'UNKNOWN',
      trafficSource: 'DIRECT' as const,
      uniqueVisitors,
      loadedVisitors,
    });
    await database.client.gameDailyStatistic.createMany({
      data: [
        day(trending, '2026-11-20', 30, 2),
        // Ten days ago: outside the 7-day trending window, inside the 30-day popularity window.
        day(popular, '2026-11-10', 90, 80),
        // Below the 5 visitors trending needs, however many likes.
        { ...day(quiet, '2026-11-20', 4, 4), likes: 40 },
        day(draft, '2026-11-20', 500, 500),
      ],
    });

    const rankings = rankingsApi();
    const lines = await run(computeTrendingJob, { now: NOW, internalApi: rankings.api });
    const scores = await database.client.game.findMany({
      where: { id: { in: [trending, popular, quiet, draft] } },
      select: {
        id: true,
        trendingScore: true,
        popularityScore: true,
        hasHotBadge: true,
        hasTopBadge: true,
      },
    });
    const byId = new Map(scores.map((score) => [score.id, score]));
    expect(byId.get(trending)).toMatchObject({
      trendingScore: 30,
      popularityScore: 2,
      hasHotBadge: true,
      hasTopBadge: false,
    });
    expect(byId.get(popular)).toMatchObject({
      trendingScore: 0,
      popularityScore: 80,
      hasHotBadge: false,
      hasTopBadge: true,
    });
    expect(byId.get(quiet)).toMatchObject({
      trendingScore: 0,
      popularityScore: 4,
      hasHotBadge: false,
      hasTopBadge: false,
    });
    expect(byId.get(draft)).toMatchObject({
      trendingScore: 0,
      popularityScore: 0,
      hasHotBadge: false,
      hasTopBadge: false,
    });
    expect(lineOf(lines, 'game scores computed')).toMatchObject({ hot: 1, top: 1 });
    expect(rankings.refreshes()).toBe(1);

    const again = await run(computeTrendingJob, { now: NOW, internalApi: rankings.api });
    expect(lineOf(again, 'game scores computed')?.changed).toBe(0);
  });
});

describe('purge-old-analytics-events', () => {
  const NOW = new Date('2026-06-01T04:30:00Z');
  // With the default 90 days kept, both are too old.
  const FINAL_DAY = '2026-02-01';
  const OPEN_DAY = '2026-02-02';

  it('creates the days ahead, drops old final days and keeps an old day whose rollup is not final', async () => {
    const finalEvent = event('page_view', `${FINAL_DAY}T10:00:00.000Z`);
    const openEvent = event('page_view', `${OPEN_DAY}T10:00:00.000Z`);
    await storeEvents(database.client, [finalEvent, openEvent]);
    await rollUpDay(database.client, FINAL_DAY, { isFinal: true, now: NOW });
    await rollUpDay(database.client, OPEN_DAY, { isFinal: false, now: NOW });

    const lines = await run(purgeOldAnalyticsEventsJob, { now: NOW });
    expect(lineOf(lines, 'analytics partitions maintained')).toMatchObject({
      created: 8,
      dropped: [FINAL_DAY],
    });
    expect(lineOf(lines, 'old analytics partitions kept: their rollup is not final')?.days).toEqual(
      [OPEN_DAY],
    );
    const days = await eventPartitionDays(database.client);
    expect(days).not.toContain(FINAL_DAY);
    expect(days).toContain(OPEN_DAY);
    expect(days).toEqual(
      expect.arrayContaining([
        '2026-06-01',
        '2026-06-02',
        '2026-06-03',
        '2026-06-04',
        '2026-06-05',
        '2026-06-06',
        '2026-06-07',
        '2026-06-08',
      ]),
    );
    const ids = await storedEventIds();
    expect(ids).toContain(openEvent.id);
    expect(ids).not.toContain(finalEvent.id);

    const again = await run(purgeOldAnalyticsEventsJob, { now: NOW });
    expect(lineOf(again, 'analytics partitions maintained')).toMatchObject({
      created: 0,
      dropped: [],
    });
  });
});
