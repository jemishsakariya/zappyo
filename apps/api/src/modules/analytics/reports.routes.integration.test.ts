/**
 * P7-BE-07: the seven analytics reports against seeded daily summary rows (this file's own database, so the
 * sums are exact, and its raw events are renamed out of reach), and P7-BE-06's internal refresh route.
 */
import {
  AnalyticsCategoriesReportSchema,
  AnalyticsDevicesReportSchema,
  AnalyticsGameReportSchema,
  AnalyticsGameRowSchema,
  AnalyticsOverviewSchema,
  AnalyticsSearchQueriesReportSchema,
  AnalyticsTrafficSourcesReportSchema,
  dataOf,
  ErrorBodySchema,
  INTERNAL_REFRESH_GAME_RANKINGS_PATH,
  listOf,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp, TEST_INTERNAL_SECRET, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();

let testApp: TestApp;
let viewer: SignedInAdmin;
let outsider: SignedInAdmin;
let puzzle: { id: string; slug: string };
let racer: { id: string; slug: string };
let puzzles: { id: string };
let racing: { id: string };

const DAY_ONE = '2026-12-10';
const DAY_TWO = '2026-12-11';

function day(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

beforeAll(async () => {
  // The reports read only the summary tables: with the raw events out of reach, a report that touched them
  // would fail.
  await database.client.$executeRaw`ALTER SCHEMA analytics RENAME TO analytics_out_of_reach`;
  testApp = await buildTestApp({ database: database.client });
  viewer = await loginAsAdmin(database.client, { permissions: ['analytics.view'] });
  outsider = await loginAsAdmin(database.client, { permissions: ['games.view'] });
  puzzles = await database.client.category.create({ data: { slug: 'puzzles', name: 'Puzzles' } });
  racing = await database.client.category.create({ data: { slug: 'racing', name: 'Racing' } });
  puzzle = await database.client.game.create({
    data: {
      gameKey: 'gpuzzle01',
      slug: 'block-puzzle',
      title: 'Block Puzzle',
      integrationMethod: 'ZIP_UPLOAD',
      gameType: 'PHASER',
      primaryCategoryId: puzzles.id,
    },
    select: { id: true, slug: true },
  });
  racer = await database.client.game.create({
    data: {
      gameKey: 'gracer001',
      slug: 'car-racing',
      title: 'Car Racing',
      integrationMethod: 'EXTERNAL_URL',
      primaryCategoryId: racing.id,
    },
    select: { id: true, slug: true },
  });
  await database.client.gameCategory.createMany({
    data: [
      { gameId: puzzle.id, categoryId: puzzles.id },
      { gameId: racer.id, categoryId: racing.id },
    ],
  });

  const empty = {
    pageViews: 0,
    uniqueVisitors: 0,
    playerLoads: 0,
    launchAttempts: 0,
    successfulLoads: 0,
    failedLoads: 0,
  };
  await database.client.gameDailyStatistic.createMany({
    data: [
      {
        ...empty,
        statDate: day(DAY_ONE),
        gameId: puzzle.id,
        device: 'DESKTOP',
        country: 'DE',
        trafficSource: 'DIRECT',
        pageViews: 10,
        uniqueVisitors: 6,
        playerLoads: 9,
        launchAttempts: 8,
        successfulLoads: 6,
        successfulLoadsSdkReady: 4,
        failedLoads: 2,
        failedLoadsTimeout: 2,
        loadTimeMsSum: 6_000n,
        loadTimeCount: 6,
        sessions: 5,
        sessionSecondsSum: 500n,
        likes: 2,
      },
      {
        ...empty,
        statDate: day(DAY_TWO),
        gameId: puzzle.id,
        device: 'MOBILE',
        country: 'OTHER',
        trafficSource: 'SEARCH_ENGINE',
        pageViews: 4,
        uniqueVisitors: 3,
        launchAttempts: 2,
        successfulLoads: 2,
        favoritesAdded: 1,
      },
      {
        ...empty,
        statDate: day(DAY_TWO),
        gameId: racer.id,
        device: 'DESKTOP',
        country: 'DE',
        trafficSource: 'SOCIAL',
        pageViews: 20,
        uniqueVisitors: 15,
        launchAttempts: 20,
        successfulLoads: 10,
        failedLoads: 10,
        failedLoadsGameError: 10,
      },
    ],
  });
  await database.client.siteDailyStatistic.createMany({
    data: [
      {
        statDate: day(DAY_ONE),
        device: 'DESKTOP',
        country: 'DE',
        trafficSource: 'DIRECT',
        pageViews: 100,
        uniqueVisitors: 40,
        searches: 7,
        zeroResultSearches: 2,
      },
      {
        statDate: day(DAY_TWO),
        device: 'MOBILE',
        country: 'OTHER',
        trafficSource: 'SEARCH_ENGINE',
        pageViews: 50,
        uniqueVisitors: 30,
        searches: 3,
      },
    ],
  });
  await database.client.categoryDailyStatistic.createMany({
    data: [
      {
        statDate: day(DAY_ONE),
        categoryId: puzzles.id,
        device: 'DESKTOP',
        country: 'DE',
        trafficSource: 'DIRECT',
        categoryViews: 12,
        uniqueVisitors: 9,
      },
    ],
  });
  await database.client.searchQueryDailyStatistic.createMany({
    data: [
      { statDate: day(DAY_ONE), normalizedQuery: 'puzzle', searches: 5, zeroResultSearches: 0 },
      { statDate: day(DAY_TWO), normalizedQuery: 'puzzle', searches: 2, zeroResultSearches: 0 },
      { statDate: day(DAY_ONE), normalizedQuery: 'zelda', searches: 2, zeroResultSearches: 2 },
      { statDate: day(DAY_TWO), normalizedQuery: 'cars', searches: 1, zeroResultSearches: 0 },
    ],
  });
});

afterAll(async () => {
  await testApp.close();
});

function get(url: string, admin: SignedInAdmin = viewer) {
  return testApp.app.inject({ url, cookies: admin.cookies });
}

async function read<Output>(
  schema: { parse: (value: unknown) => Output },
  url: string,
): Promise<Output> {
  const response = await get(url);
  expect(response.statusCode, response.body).toBe(200);
  return schema.parse(response.json());
}

const RANGE = `from=${DAY_ONE}&to=2026-12-12`;

describe('access', () => {
  it.each([
    '/v1/admin/analytics/overview',
    '/v1/admin/analytics/games',
    '/v1/admin/analytics/categories',
    '/v1/admin/analytics/search-queries',
    '/v1/admin/analytics/devices',
    '/v1/admin/analytics/traffic-sources',
  ])('%s needs analytics.view', async (path) => {
    const refused = await get(`${path}?${RANGE}`, outsider);
    expect(refused.statusCode, refused.body).toBe(403);
    const anonymous = await testApp.app.inject({ url: `${path}?${RANGE}` });
    expect(anonymous.statusCode, anonymous.body).toBe(401);
  });

  it('refuses a range longer than 366 days', async () => {
    const response = await get('/v1/admin/analytics/overview?from=2025-01-01&to=2026-12-31');
    expect(response.statusCode, response.body).toBe(400);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /v1/admin/analytics/overview', () => {
  it('sums the site and the games, with one row per day of the range (zeros included)', async () => {
    const { data } = await read(
      dataOf(AnalyticsOverviewSchema),
      `/v1/admin/analytics/overview?${RANGE}`,
    );
    expect(data.range).toEqual({ from: DAY_ONE, to: '2026-12-12' });
    expect(data.totals).toMatchObject({
      pageViews: 150,
      estimatedVisitors: 70,
      searches: 10,
      launchAttempts: 30,
      successfulLoads: 18,
      successfulLoadsSdkReady: 4,
      failedLoads: 12,
      failedLoadsByReason: { TIMEOUT: 2, FRAME_FAILED: 0, GAME_ERROR: 10 },
      failureRate: 0.4,
      averageLoadMs: 1_000,
      averageSessionSeconds: 100,
      favoritesAdded: 1,
      likes: 2,
    });
    expect(data.days.map((row) => [row.date, row.pageViews, row.launchAttempts])).toEqual([
      [DAY_ONE, 100, 8],
      [DAY_TWO, 50, 22],
      ['2026-12-12', 0, 0],
    ]);
    expect(data.days[2]?.failureRate).toBeNull();
  });

  it('gives the games’ own page views and no searches once a filter chooses games', async () => {
    const { data } = await read(
      dataOf(AnalyticsOverviewSchema),
      `/v1/admin/analytics/overview?${RANGE}&categoryId=${puzzles.id}`,
    );
    expect(data.totals).toMatchObject({
      pageViews: 14,
      estimatedVisitors: 9,
      launchAttempts: 10,
      searches: null,
    });
  });

  it('filters by device, country, traffic source and game type', async () => {
    const overview = async (filter: string) =>
      (
        await read(
          dataOf(AnalyticsOverviewSchema),
          `/v1/admin/analytics/overview?${RANGE}&${filter}`,
        )
      ).data.totals;
    expect(await overview('device=MOBILE')).toMatchObject({ pageViews: 50, launchAttempts: 2 });
    expect(await overview('country=DE')).toMatchObject({ pageViews: 100, launchAttempts: 28 });
    expect(await overview('trafficSource=SOCIAL')).toMatchObject({ launchAttempts: 20 });
    expect(await overview('gameType=EXTERNAL_IFRAME')).toMatchObject({
      pageViews: 20,
      launchAttempts: 20,
    });
  });
});

describe('GET /v1/admin/analytics/games', () => {
  it('pages and sorts the games on the server', async () => {
    const body = await read(
      listOf(AnalyticsGameRowSchema),
      `/v1/admin/analytics/games?${RANGE}&sort=-failureRate&pageSize=1`,
    );
    expect(body.meta).toEqual({ page: 1, pageSize: 1, total: 2, totalPages: 2 });
    expect(body.data[0]?.game).toEqual({
      id: racer.id,
      title: 'Car Racing',
      slug: 'car-racing',
      gameType: 'EXTERNAL_IFRAME',
    });
    expect(body.data[0]?.failureRate).toBe(0.5);

    const byTitle = await read(
      listOf(AnalyticsGameRowSchema),
      `/v1/admin/analytics/games?${RANGE}&sort=title`,
    );
    expect(byTitle.data.map((row) => row.game.slug)).toEqual(['block-puzzle', 'car-racing']);
    expect(byTitle.data[0]).toMatchObject({ pageViews: 14, estimatedVisitors: 9 });

    const beyond = await read(
      listOf(AnalyticsGameRowSchema),
      `/v1/admin/analytics/games?${RANGE}&page=3&pageSize=1`,
    );
    expect(beyond).toEqual({ data: [], meta: { page: 3, pageSize: 1, total: 2, totalPages: 2 } });
  });
});

describe('GET /v1/admin/analytics/games/{gameId}', () => {
  it('gives one game’s totals and days', async () => {
    const { data } = await read(
      dataOf(AnalyticsGameReportSchema),
      `/v1/admin/analytics/games/${puzzle.id}?${RANGE}&device=DESKTOP`,
    );
    expect(data.game.slug).toBe('block-puzzle');
    expect(data.totals).toMatchObject({ pageViews: 10, launchAttempts: 8, likes: 2 });
    expect(data.days).toHaveLength(3);
  });

  it('answers 404 for an unknown game', async () => {
    const response = await get(
      `/v1/admin/analytics/games/0190f0f0-0000-7000-8000-00000000dead?${RANGE}`,
    );
    expect(response.statusCode, response.body).toBe(404);
  });
});

describe('the other reports', () => {
  it('sums each category’s views and games', async () => {
    const { data } = await read(
      dataOf(AnalyticsCategoriesReportSchema),
      `/v1/admin/analytics/categories?${RANGE}`,
    );
    expect(
      data.rows.map((row) => [row.category.slug, row.categoryViews, row.launchAttempts]),
    ).toEqual([
      ['puzzles', 12, 10],
      ['racing', 0, 20],
    ]);
  });

  it('lists the top search terms and those that found nothing', async () => {
    const { data } = await read(
      dataOf(AnalyticsSearchQueriesReportSchema),
      `/v1/admin/analytics/search-queries?${RANGE}&limit=2`,
    );
    expect(data.totalSearches).toBe(10);
    expect(data.topTerms).toEqual([
      { query: 'puzzle', searches: 7, zeroResultSearches: 0 },
      { query: 'zelda', searches: 2, zeroResultSearches: 2 },
    ]);
    expect(data.zeroResultTerms).toEqual([{ query: 'zelda', searches: 2, zeroResultSearches: 2 }]);
  });

  it('gives every device class and every traffic source, zeros included', async () => {
    const devices = await read(
      dataOf(AnalyticsDevicesReportSchema),
      `/v1/admin/analytics/devices?${RANGE}`,
    );
    expect(devices.data.rows.map((row) => [row.device, row.pageViews])).toEqual([
      ['DESKTOP', 100],
      ['MOBILE', 50],
      ['TABLET', 0],
      ['UNKNOWN', 0],
    ]);
    const sources = await read(
      dataOf(AnalyticsTrafficSourcesReportSchema),
      `/v1/admin/analytics/traffic-sources?${RANGE}`,
    );
    expect(sources.data.rows.map((row) => [row.trafficSource, row.launchAttempts])).toEqual([
      ['DIRECT', 8],
      ['SEARCH_ENGINE', 2],
      ['SOCIAL', 20],
      ['REFERRAL', 0],
      ['CAMPAIGN', 0],
    ]);
  });
});

describe(`POST ${INTERNAL_REFRESH_GAME_RANKINGS_PATH}`, () => {
  it('needs the internal secret', async () => {
    const refused = await testApp.app.inject({
      method: 'POST',
      url: INTERNAL_REFRESH_GAME_RANKINGS_PATH,
      headers: { 'x-internal-secret': 'wrong-secret' },
    });
    expect(refused.statusCode, refused.body).toBe(403);
    expect(testApp.cacheRefreshes).toEqual([]);
  });

  it('clears the cached game lists and homepage and refreshes the website', async () => {
    const response = await testApp.app.inject({
      method: 'POST',
      url: INTERNAL_REFRESH_GAME_RANKINGS_PATH,
      headers: { 'x-internal-secret': TEST_INTERNAL_SECRET },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({ data: { tags: ['games', 'home'] } });
    expect(testApp.cacheRefreshes).toEqual([['games', 'home']]);
  });
});
