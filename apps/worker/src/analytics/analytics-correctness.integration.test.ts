/**
 * P7-PL-02, the analytics correctness check: known traffic through the real path, compared with every report.
 *
 * A fixed set of events for two known games, devices, traffic sources and days (yesterday and today, UTC) is
 * posted to the real API's `POST /v1/analytics/events` (the API runs as its own process, `api-server.ts`,
 * on this file's database and without `ANALYTICS_TEST_TRAFFIC`), with ordinary browser user agents and fixed
 * tab ids. Beside it comes traffic that must not count: a crawler, a headless browser, events dated more than
 * 24 hours back or in the future, and a request with no browser user agent; and one visitor loads a game more
 * often than the per-visitor cap. The worker's own jobs then run as the queue runs them: flush, rollup, final
 * run, scores. Every number of every report (`GET /v1/admin/analytics/*`) and of the dashboard's activity is
 * compared with the numbers worked out by hand below; then the rollup and the final run go again and nothing
 * changes, `plays_count` included.
 *
 * The known traffic (A and B are the games; A is in category C1, B in C2):
 *
 * | Visitor | Day       | Device  | Source        | Country      | What happens                                       |
 * |---------|-----------|---------|---------------|--------------|----------------------------------------------------|
 * | V1      | yesterday | desktop | direct        | none         | home, A's page, plays A (SDK ready, 1 s), starts,  |
 * |         |           |         |               |              | game over, 120 s session, favourite, C1, "puzzle"  |
 * | V2      | yesterday | phone   | search engine | FR (→ OTHER) | B's page, a timeout, then a frame load (3 s), 60 s |
 * |         |           |         |               |              | session, "zzqx" (nothing found)                    |
 * | V3      | today     | desktop | direct        | none         | A's page, the frame fails, search page, "Puzzle ", |
 * |         |           |         |               |              | "zzqx", C1; and three events dated out of range    |
 * | V4      | today     | desktop | campaign      | DE           | A's page, 12 launches each loaded (SDK, 0.5 s): 10 |
 * |         |           |         |               |              | count; a 300 s session, favourite                   |
 * | bots    | today     | —       | —             | —            | a crawler and a headless browser each play A, etc. |
 */
import { createHash, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';

import { sql } from '@zappyo/database';
import {
  analyticsBufferKeyOf,
  GAME_STATUSES,
  PAGE_SIZE_DEFAULT,
  SETTINGS_DEFAULTS,
  type AnalyticsMetrics,
  type BrowserEventName,
} from '@zappyo/validation';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { startApiServer, type ApiServer } from '#test/helpers/api-server.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  unusedStorage,
} from '#test/helpers/test-worker.js';

import type { JobDefinition, JobServices } from '../common/define-job.js';
import type { InternalApi } from '../common/internal-api.js';
import { createAnalyticsBuffer } from './analytics-buffer.js';
import { computeTrendingJob } from './compute-trending.job.js';
import { addDays, utcDateOf } from './event-partitions.js';
import { flushEventBufferJob } from './flush-event-buffer.job.js';
import {
  finaliseDailyStatisticsJob,
  rollupDailyStatisticsJob,
} from './rollup-daily-statistics.job.js';

const database = useTestDatabase();
const redis = new Redis(inject('redisUrl'), { lazyConnect: true, maxRetriesPerRequest: 1 });
/** The list the API pushes onto: it runs with `NODE_ENV=test` and no key scope. */
const bufferKey = analyticsBufferKeyOf('test');
const analyticsBuffer = createAnalyticsBuffer({ redis, key: bufferKey });

const WEB_ORIGIN = 'https://zappyo.test';
const ADMIN_ORIGIN = 'https://admin.zappyo.test';
const ADMIN_COOKIE = '__Host-zappyo_admin';

const DESKTOP_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const CRAWLER = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const HEADLESS =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36';

/** Fixed per-tab ids, one per visitor. */
const TAB = {
  v1: 'correctness-tab-visitor-1',
  v2: 'correctness-tab-visitor-2',
  v3: 'correctness-tab-visitor-3',
  v4: 'correctness-tab-visitor-4',
  crawler: 'correctness-tab-crawler-0',
  headless: 'correctness-tab-headless-0',
} as const;

let api: ApiServer;
let adminCookie = '';

/** Yesterday and today (UTC), fixed when the traffic is sent. */
let yesterday = '';
let today = '';

const ids = { gameA: '', gameB: '', categoryC1: '', categoryC2: '' };
const GAME_A = { title: 'Correctness Game A', slug: 'correctness-game-a' };
const GAME_B = { title: 'Correctness Game B', slug: 'correctness-game-b' };

// ── Running the worker's jobs ─────────────────────────────────────────────────────────────────────────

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

/** Runs a job once, as the worker does, at `now`; returns its log lines. */
async function run(
  job: JobDefinition,
  {
    now,
    payload = {},
    internalApi = unusedInternalApi(),
  }: {
    now: Date;
    payload?: unknown;
    internalApi?: InternalApi;
  },
): Promise<Array<Record<string, unknown>>> {
  const captured = captureLogger();
  const services: JobServices = {
    logger: captured.logger,
    database: database.client,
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

// ── Sending the known traffic ─────────────────────────────────────────────────────────────────────────

interface Visitor {
  userAgent: string;
  tabId?: string;
  country?: string;
  entry?: {
    referrerHost: string | null;
    campaignSource: string | null;
    campaignMedium: string | null;
  };
}

interface SentEvent {
  name: BrowserEventName;
  occurredAt: string;
  properties: Record<string, unknown>;
}

/** Posts one batch the way the website's beacon does; the API always answers `202`. */
async function send(visitor: Visitor, events: readonly SentEvent[]): Promise<void> {
  const response = await fetch(`${api.url}/v1/analytics/events`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: WEB_ORIGIN,
      'user-agent': visitor.userAgent,
      ...(visitor.country === undefined ? {} : { 'cf-ipcountry': visitor.country }),
    },
    body: JSON.stringify({
      ...(visitor.tabId === undefined ? {} : { tabId: visitor.tabId }),
      ...(visitor.entry === undefined ? {} : { entry: visitor.entry }),
      events,
    }),
  });
  expect(response.status, await response.text()).toBe(202);
}

function event(
  name: BrowserEventName,
  occurredAt: string,
  properties: Record<string, unknown>,
): SentEvent {
  return { name, occurredAt, properties };
}

/** One game's player funnel events, all at `at`. */
function gameEvents(at: string, gameId: string) {
  return {
    page: () =>
      event('page_view', at, {
        path: `/games/${gameId === ids.gameA ? GAME_A.slug : GAME_B.slug}`,
        pageType: 'GAME',
        referrerHost: null,
        gameId,
      }),
    player: () => event('game_player_load', at, { gameId }),
    click: () => event('game_play_click', at, { gameId }),
    launch: () =>
      event('game_launch_attempt', at, { gameId, buildId: null, adapter: 'external-iframe' }),
    loaded: (loadMs: number, signal: 'SDK_READY' | 'FRAME_LOAD') =>
      event('game_load_success', at, { gameId, buildId: null, loadMs, signal }),
    failed: (reason: 'TIMEOUT' | 'FRAME_FAILED' | 'GAME_ERROR') =>
      event('game_load_failure', at, { gameId, buildId: null, reason }),
    started: () => event('game_started', at, { gameId }),
    over: () => event('game_over', at, { gameId }),
    session: (durationSeconds: number) =>
      event('game_session_end', at, { gameId, durationSeconds }),
    favorite: () => event('favorite_added', at, { gameId }),
  };
}

function search(at: string, query: string, resultCount: number): SentEvent {
  return event('search_performed', at, { query, resultCount });
}

function categoryView(at: string, categoryId: string): SentEvent {
  return event('category_view', at, { categoryId });
}

/** The events a bot sends today: a full play of A and more, all of it to be left out. */
function botEvents(at: string): SentEvent[] {
  const a = gameEvents(at, ids.gameA);
  return [
    a.page(),
    a.player(),
    a.launch(),
    a.loaded(100, 'SDK_READY'),
    a.started(),
    a.session(30),
    a.favorite(),
    categoryView(at, ids.categoryC1),
    search(at, 'puzzle', 3),
  ];
}

const STORED_EVENTS = { v1: 12, v2: 8, v3: 8, v4: 28, bots: 18 };

/**
 * Sends the whole known traffic. Yesterday's events are dated 23:59:30 and today's 30 seconds ago, so each
 * lands on its day and within the 24 hours the API accepts (the caller keeps clear of midnight).
 */
async function sendKnownTraffic(now: Date): Promise<void> {
  const d1 = `${yesterday}T23:59:30.000Z`;
  const d2 = new Date(now.getTime() - 30_000).toISOString();
  const tooOld = new Date(now.getTime() - 25 * 60 * 60_000).toISOString();
  const inTheFuture = new Date(now.getTime() + 10 * 60_000).toISOString();

  // V1: desktop, direct, yesterday.
  const v1a = gameEvents(d1, ids.gameA);
  await send({ userAgent: DESKTOP_CHROME, tabId: TAB.v1 }, [
    event('page_view', d1, { path: '/', pageType: 'HOME', referrerHost: null }),
    v1a.page(),
    v1a.player(),
    v1a.click(),
    v1a.launch(),
    v1a.loaded(1_000, 'SDK_READY'),
    v1a.started(),
    v1a.over(),
    v1a.session(120),
    v1a.favorite(),
    categoryView(d1, ids.categoryC1),
    search(d1, 'puzzle', 3),
  ]);

  // V2: a phone from a search engine, yesterday, in a country too small to keep (→ OTHER).
  const v2b = gameEvents(d1, ids.gameB);
  await send(
    {
      userAgent: IPHONE_SAFARI,
      tabId: TAB.v2,
      country: 'FR',
      entry: { referrerHost: 'www.google.com', campaignSource: null, campaignMedium: null },
    },
    [
      v2b.page(),
      v2b.player(),
      v2b.launch(),
      v2b.failed('TIMEOUT'),
      v2b.launch(),
      v2b.loaded(3_000, 'FRAME_LOAD'),
      v2b.session(60),
      search(d1, 'zzqx', 0),
    ],
  );

  // V3: desktop, direct, today; the same batch carries three events dated out of range, dropped alone.
  const v3a = gameEvents(d2, ids.gameA);
  await send({ userAgent: DESKTOP_CHROME, tabId: TAB.v3 }, [
    gameEvents(tooOld, ids.gameA).page(),
    gameEvents(tooOld, ids.gameA).launch(),
    v3a.page(),
    v3a.player(),
    v3a.launch(),
    v3a.failed('FRAME_FAILED'),
    event('page_view', d2, { path: '/search', pageType: 'SEARCH', referrerHost: null }),
    search(d2, 'Puzzle  ', 3),
    search(d2, 'zzqx', 0),
    categoryView(d2, ids.categoryC1),
    gameEvents(inTheFuture, ids.gameA).loaded(200, 'SDK_READY'),
  ]);

  // V4: desktop from a campaign, today, in Germany (28 events: kept as DE); 12 loads of A, 10 count.
  const v4a = gameEvents(d2, ids.gameA);
  const v4 = {
    userAgent: DESKTOP_CHROME,
    tabId: TAB.v4,
    country: 'DE',
    entry: { referrerHost: null, campaignSource: 'Newsletter', campaignMedium: 'email' },
  };
  const loads = Array.from({ length: 12 }, () => [
    v4a.launch(),
    v4a.loaded(500, 'SDK_READY'),
  ]).flat();
  await send(v4, [v4a.page(), v4a.player(), ...loads.slice(0, 18)]);
  await send(v4, [...loads.slice(18), v4a.session(300), v4a.favorite()]);

  // Traffic that must not count: a crawler and a headless browser (stored, flagged), and a request
  // without a browser's user agent (dropped).
  await send({ userAgent: CRAWLER, tabId: TAB.crawler }, botEvents(d2));
  await send({ userAgent: HEADLESS, tabId: TAB.headless }, botEvents(d2));
  await send({ userAgent: 'x', tabId: TAB.v3 }, [gameEvents(d2, ids.gameA).page()]);
}

// ── Reading the reports ───────────────────────────────────────────────────────────────────────────────

async function report(path: string, query: Record<string, string> = {}): Promise<unknown> {
  const params = new URLSearchParams({ from: yesterday, to: today, ...query });
  const response = await fetch(`${api.url}/v1/admin${path}?${params.toString()}`, {
    headers: { cookie: `${ADMIN_COOKIE}=${adminCookie}` },
  });
  const body: unknown = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return body;
}

/** Every report the API gives, as read now. */
async function readAllReports(): Promise<Record<string, unknown>> {
  return {
    overview: await report('/analytics/overview'),
    overviewGermany: await report('/analytics/overview', { country: 'DE' }),
    games: await report('/analytics/games'),
    gameA: await report(`/analytics/games/${ids.gameA}`),
    gameB: await report(`/analytics/games/${ids.gameB}`),
    categories: await report('/analytics/categories'),
    searchQueries: await report('/analytics/search-queries'),
    devices: await report('/analytics/devices'),
    trafficSources: await report('/analytics/traffic-sources'),
    dashboard: await report('/dashboard'),
  };
}

// ── The expected numbers, worked out by hand from the table above ─────────────────────────────────────

const NO_FAILURES = { TIMEOUT: 0, FRAME_FAILED: 0, GAME_ERROR: 0 };

/** A report row: every count not named is 0, every rate not named is `null`. */
function numbers(change: Partial<AnalyticsMetrics>): AnalyticsMetrics {
  return {
    pageViews: 0,
    estimatedVisitors: 0,
    playerLoads: 0,
    launchAttempts: 0,
    successfulLoads: 0,
    successfulLoadsSdkReady: 0,
    failedLoads: 0,
    failedLoadsByReason: NO_FAILURES,
    sessions: 0,
    sessionSeconds: 0,
    gameStarts: 0,
    gameOvers: 0,
    favoritesAdded: 0,
    likes: 0,
    dislikes: 0,
    failureRate: null,
    averageLoadMs: null,
    averageSessionSeconds: null,
    ...change,
  };
}

/** Game A over both days: V1 yesterday, V3 and V4 today. */
const GAME_A_TOTALS = numbers({
  pageViews: 3,
  estimatedVisitors: 3,
  playerLoads: 3,
  launchAttempts: 14,
  successfulLoads: 11,
  successfulLoadsSdkReady: 11,
  failedLoads: 1,
  failedLoadsByReason: { ...NO_FAILURES, FRAME_FAILED: 1 },
  sessions: 2,
  sessionSeconds: 420,
  gameStarts: 1,
  gameOvers: 1,
  favoritesAdded: 2,
  failureRate: 1 / 14,
  averageLoadMs: 7_000 / 13,
  averageSessionSeconds: 210,
});

/** Game B: V2 yesterday. */
const GAME_B_TOTALS = numbers({
  pageViews: 1,
  estimatedVisitors: 1,
  playerLoads: 1,
  launchAttempts: 2,
  successfulLoads: 1,
  failedLoads: 1,
  failedLoadsByReason: { ...NO_FAILURES, TIMEOUT: 1 },
  sessions: 1,
  sessionSeconds: 60,
  failureRate: 0.5,
  averageLoadMs: 3_000,
  averageSessionSeconds: 60,
});

/** V4 alone: today, desktop, from a campaign, in Germany. */
const CAMPAIGN_NUMBERS = numbers({
  pageViews: 1,
  estimatedVisitors: 1,
  playerLoads: 1,
  launchAttempts: 12,
  successfulLoads: 10,
  successfulLoadsSdkReady: 10,
  sessions: 1,
  sessionSeconds: 300,
  favoritesAdded: 1,
  failureRate: 0,
  averageLoadMs: 500,
  averageSessionSeconds: 300,
});

function expectedReports(): Record<string, unknown> {
  const range = { from: yesterday, to: today };
  const gameRef = (id: string, game: { title: string; slug: string }) => ({
    id,
    title: game.title,
    slug: game.slug,
    gameType: 'EXTERNAL_IFRAME',
  });
  const gameA = gameRef(ids.gameA, GAME_A);
  const gameB = gameRef(ids.gameB, GAME_B);

  // The site's page views and visitors: V1 2 views and V2 1 yesterday; V3 2 and V4 1 today.
  const yesterdayNumbers = numbers({
    pageViews: 3,
    estimatedVisitors: 2,
    playerLoads: 2,
    launchAttempts: 3,
    successfulLoads: 2,
    successfulLoadsSdkReady: 1,
    failedLoads: 1,
    failedLoadsByReason: { ...NO_FAILURES, TIMEOUT: 1 },
    sessions: 2,
    sessionSeconds: 180,
    gameStarts: 1,
    gameOvers: 1,
    favoritesAdded: 1,
    failureRate: 1 / 3,
    averageLoadMs: 2_000,
    averageSessionSeconds: 90,
  });
  const todayNumbers = numbers({
    pageViews: 3,
    estimatedVisitors: 2,
    playerLoads: 2,
    launchAttempts: 13,
    successfulLoads: 10,
    successfulLoadsSdkReady: 10,
    failedLoads: 1,
    failedLoadsByReason: { ...NO_FAILURES, FRAME_FAILED: 1 },
    sessions: 1,
    sessionSeconds: 300,
    favoritesAdded: 1,
    failureRate: 1 / 13,
    averageLoadMs: 500,
    averageSessionSeconds: 300,
  });
  const siteTotals = numbers({
    pageViews: 6,
    estimatedVisitors: 4,
    playerLoads: 4,
    launchAttempts: 16,
    successfulLoads: 12,
    successfulLoadsSdkReady: 11,
    failedLoads: 2,
    failedLoadsByReason: { ...NO_FAILURES, TIMEOUT: 1, FRAME_FAILED: 1 },
    sessions: 3,
    sessionSeconds: 480,
    gameStarts: 1,
    gameOvers: 1,
    favoritesAdded: 2,
    failureRate: 2 / 16,
    averageLoadMs: 10_000 / 14,
    averageSessionSeconds: 160,
  });

  return {
    overview: {
      data: {
        range,
        totals: { ...siteTotals, searches: 4 },
        days: [
          { date: yesterday, ...yesterdayNumbers, searches: 2 },
          { date: today, ...todayNumbers, searches: 2 },
        ],
      },
    },
    overviewGermany: {
      data: {
        range,
        totals: { ...CAMPAIGN_NUMBERS, searches: 0 },
        days: [
          { date: yesterday, ...numbers({}), searches: 0 },
          { date: today, ...CAMPAIGN_NUMBERS, searches: 0 },
        ],
      },
    },
    games: {
      data: [
        { game: gameA, ...GAME_A_TOTALS },
        { game: gameB, ...GAME_B_TOTALS },
      ],
      meta: { page: 1, pageSize: PAGE_SIZE_DEFAULT, total: 2, totalPages: 1 },
    },
    gameA: {
      data: {
        range,
        game: gameA,
        totals: GAME_A_TOTALS,
        days: [
          {
            date: yesterday,
            ...numbers({
              pageViews: 1,
              estimatedVisitors: 1,
              playerLoads: 1,
              launchAttempts: 1,
              successfulLoads: 1,
              successfulLoadsSdkReady: 1,
              sessions: 1,
              sessionSeconds: 120,
              gameStarts: 1,
              gameOvers: 1,
              favoritesAdded: 1,
              failureRate: 0,
              averageLoadMs: 1_000,
              averageSessionSeconds: 120,
            }),
          },
          {
            date: today,
            ...numbers({
              pageViews: 2,
              estimatedVisitors: 2,
              playerLoads: 2,
              launchAttempts: 13,
              successfulLoads: 10,
              successfulLoadsSdkReady: 10,
              failedLoads: 1,
              failedLoadsByReason: { ...NO_FAILURES, FRAME_FAILED: 1 },
              sessions: 1,
              sessionSeconds: 300,
              favoritesAdded: 1,
              failureRate: 1 / 13,
              averageLoadMs: 500,
              averageSessionSeconds: 300,
            }),
          },
        ],
      },
    },
    gameB: {
      data: {
        range,
        game: gameB,
        totals: GAME_B_TOTALS,
        days: [
          { date: yesterday, ...GAME_B_TOTALS },
          { date: today, ...numbers({}) },
        ],
      },
    },
    categories: {
      data: {
        range,
        rows: [
          {
            category: { id: ids.categoryC1, name: 'Correctness C1', slug: 'correctness-c1' },
            categoryViews: 2,
            ...GAME_A_TOTALS,
          },
          {
            category: { id: ids.categoryC2, name: 'Correctness C2', slug: 'correctness-c2' },
            categoryViews: 0,
            ...GAME_B_TOTALS,
          },
        ],
      },
    },
    searchQueries: {
      data: {
        range,
        totalSearches: 4,
        topTerms: [
          { query: 'puzzle', searches: 2, zeroResultSearches: 0 },
          { query: 'zzqx', searches: 2, zeroResultSearches: 2 },
        ],
        zeroResultTerms: [{ query: 'zzqx', searches: 2, zeroResultSearches: 2 }],
      },
    },
    devices: {
      data: {
        range,
        rows: [
          { device: 'DESKTOP', ...GAME_A_TOTALS, pageViews: 5, estimatedVisitors: 3 },
          { device: 'MOBILE', ...GAME_B_TOTALS },
          { device: 'TABLET', ...numbers({}) },
          { device: 'UNKNOWN', ...numbers({}) },
        ],
      },
    },
    trafficSources: {
      data: {
        range,
        rows: [
          {
            trafficSource: 'DIRECT',
            ...numbers({
              pageViews: 4,
              estimatedVisitors: 2,
              playerLoads: 2,
              launchAttempts: 2,
              successfulLoads: 1,
              successfulLoadsSdkReady: 1,
              failedLoads: 1,
              failedLoadsByReason: { ...NO_FAILURES, FRAME_FAILED: 1 },
              sessions: 1,
              sessionSeconds: 120,
              gameStarts: 1,
              gameOvers: 1,
              favoritesAdded: 1,
              failureRate: 0.5,
              averageLoadMs: 1_000,
              averageSessionSeconds: 120,
            }),
          },
          { trafficSource: 'SEARCH_ENGINE', ...GAME_B_TOTALS },
          { trafficSource: 'SOCIAL', ...numbers({}) },
          { trafficSource: 'REFERRAL', ...numbers({}) },
          { trafficSource: 'CAMPAIGN', ...CAMPAIGN_NUMBERS },
        ],
      },
    },
    dashboard: {
      data: {
        // Both known games are published; the admin may not see builds.
        gamesByStatus: Object.fromEntries(
          GAME_STATUSES.map((status) => [status, status === 'PUBLISHED' ? 2 : 0]),
        ),
        buildsInProgress: 0,
        buildsFailed: 0,
        recentBuilds: null,
        activity: {
          range,
          launchAttempts: 16,
          successfulLoads: 12,
          estimatedVisitors: 4,
          days: [
            { date: yesterday, launchAttempts: 3, estimatedVisitors: 2 },
            { date: today, launchAttempts: 13, estimatedVisitors: 2 },
          ],
          popularGames: [
            {
              game: { id: ids.gameA, title: GAME_A.title, slug: GAME_A.slug },
              launchAttempts: 14,
              estimatedVisitors: 3,
            },
            {
              game: { id: ids.gameB, title: GAME_B.title, slug: GAME_B.slug },
              launchAttempts: 2,
              estimatedVisitors: 1,
            },
          ],
        },
        // The admin holds only the dashboard and analytics permissions.
        pendingSubmissions: null,
        queues: null,
        storage: null,
        recentActivity: null,
        ads: null,
        unavailable: [],
      },
    },
  };
}

// ── Setting up ────────────────────────────────────────────────────────────────────────────────────────

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * Waits while the clock is within two minutes of midnight (UTC): the traffic needs a whole "yesterday"
 * within the API's 24 hours and a "today" that has begun.
 */
async function keepClearOfMidnight(): Promise<void> {
  const sinceMidnight = Date.now() % DAY_MS;
  let waitMs = 0;
  if (sinceMidnight < 2 * MINUTE_MS) {
    waitMs = 2 * MINUTE_MS - sinceMidnight;
  } else if (sinceMidnight > DAY_MS - 2 * MINUTE_MS) {
    waitMs = DAY_MS - sinceMidnight + 2 * MINUTE_MS;
  }
  await new Promise((resolve) => setTimeout(resolve, waitMs));
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** A signed-in admin who holds only `dashboard.view` and `analytics.view`; returns the cookie's token. */
async function signInAnalyticsAdmin(): Promise<string> {
  const role = await database.client.role.create({
    data: {
      key: 'correctness-analytics',
      name: 'Correctness analytics',
      permissions: {
        create: ['dashboard.view', 'analytics.view'].map((key) => ({
          permission: { connect: { key } },
        })),
      },
    },
  });
  const admin = await database.client.adminUser.create({
    data: {
      email: 'correctness@example.com',
      displayName: 'Correctness',
      roles: { create: [{ role: { connect: { id: role.id } } }] },
    },
  });
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  await database.client.adminSession.create({
    data: {
      adminUserId: admin.id,
      tokenHash: sha256Hex(token),
      csrfTokenHash: sha256Hex(sha256Hex(`zappyo-csrf:${token}`)),
      state: 'ACTIVE',
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + 60 * MINUTE_MS),
    },
  });
  return token;
}

async function createKnownCatalogue(): Promise<void> {
  const c1 = await database.client.category.create({
    data: { slug: 'correctness-c1', name: 'Correctness C1' },
  });
  const c2 = await database.client.category.create({
    data: { slug: 'correctness-c2', name: 'Correctness C2' },
  });
  const game = async (categoryId: string, known: { title: string; slug: string }) =>
    database.client.game.create({
      data: {
        gameKey: `g${randomBytes(5).toString('hex')}`,
        slug: known.slug,
        title: known.title,
        integrationMethod: 'EXTERNAL_URL',
        externalUrl: 'https://games.example.com/play',
        primaryCategoryId: categoryId,
        categories: { create: [{ categoryId }] },
        status: 'PUBLISHED',
        publishedAt: new Date('2026-01-01T00:00:00Z'),
      },
    });
  ids.categoryC1 = c1.id;
  ids.categoryC2 = c2.id;
  ids.gameA = (await game(c1.id, GAME_A)).id;
  ids.gameB = (await game(c2.id, GAME_B)).id;
  // Trending needs only one visitor here, so the two small games get a trending score.
  await database.client.siteSetting.update({
    where: { groupKey: 'analytics' },
    data: { value: { ...SETTINGS_DEFAULTS.analytics, minimumVisitors: 1 } },
  });
}

beforeAll(async () => {
  await redis.del(bufferKey);
  api = await startApiServer({
    databaseUrl: database.url,
    environment: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'warn',
      WEB_ORIGIN,
      ADMIN_ORIGIN,
      API_INTERNAL_SECRET: randomBytes(24).toString('hex'),
      BOT_CHECK_MODE: 'test',
      // Automated browsers are bots here, as in production.
      ANALYTICS_TEST_TRAFFIC: '',
    },
  });
  await createKnownCatalogue();
  adminCookie = await signInAnalyticsAdmin();
}, 120_000);

afterAll(async () => {
  await api.stop();
  await redis.del(bufferKey);
  redis.disconnect();
});

// ── The check ─────────────────────────────────────────────────────────────────────────────────────────

describe('the analytics correctness check (P7-PL-02)', () => {
  let sentAt = new Date();

  it('the API keeps the real visitors’ events, flags the bots and drops what is out of range', async () => {
    await keepClearOfMidnight();
    sentAt = new Date();
    today = utcDateOf(sentAt);
    yesterday = addDays(today, -1);
    await sendKnownTraffic(sentAt);

    const lines = await run(flushEventBufferJob, { now: new Date() });
    const stored = STORED_EVENTS.v1 + STORED_EVENTS.v2 + STORED_EVENTS.v3 + STORED_EVENTS.v4;
    expect(lines.find((line) => line.msg === 'analytics events stored')?.stored).toBe(
      stored + STORED_EVENTS.bots,
    );
    expect(await redis.llen(bufferKey)).toBe(0);

    const [counts] = await database.client.$queryRaw<
      Array<{ events: bigint; bots: bigint; visitors: bigint; outOfRange: bigint }>
    >(sql`
      SELECT count(*) AS events,
        count(*) FILTER (WHERE is_suspected_bot) AS bots,
        count(DISTINCT visitor_hash) FILTER (WHERE NOT is_suspected_bot) AS visitors,
        count(*) FILTER (WHERE occurred_at < ${new Date(sentAt.getTime() - DAY_MS)}
          OR occurred_at > ${sentAt}) AS "outOfRange"
      FROM analytics.analytics_events`);
    expect(counts).toEqual({
      events: BigInt(stored + STORED_EVENTS.bots),
      bots: BigInt(STORED_EVENTS.bots),
      visitors: 4n,
      outOfRange: 0n,
    });
    // The tab ids never reach the database: only their daily hashes do.
    const raw = await database.client.$queryRaw<Array<{ text: string }>>(sql`
      SELECT row_to_json(e)::text AS text FROM analytics.analytics_events e`);
    for (const tabId of Object.values(TAB)) {
      expect(raw.some((row) => row.text.includes(tabId))).toBe(false);
    }
  });

  let firstReports: Record<string, unknown> = {};

  it('the rollup, the final run and the scores give every report exactly the known numbers', async () => {
    const now = new Date();
    for (const date of [yesterday, today]) {
      await run(rollupDailyStatisticsJob, { now, payload: { date } });
    }
    // The final run as it runs just after midnight: both days have ended by then.
    const afterBothDays = new Date(`${addDays(today, 1)}T00:20:00.000Z`);
    const rankings = rankingsApi();
    const finalised = await run(finaliseDailyStatisticsJob, {
      now: afterBothDays,
      internalApi: rankings.api,
    });
    expect(
      finalised
        .filter((line) => line.msg === 'daily statistics finalised')
        .filter((line) => line.date === yesterday || line.date === today)
        .map((line) => [line.date, line.playsAdded]),
    ).toEqual([
      [yesterday, 2],
      [today, 10],
    ]);
    await run(computeTrendingJob, { now, internalApi: rankings.api });
    expect(rankings.refreshes()).toBe(2);

    firstReports = await readAllReports();
    expect(firstReports).toEqual(expectedReports());

    // Player loads, launch attempts, successful loads and SDK game starts are four separate numbers.
    expect(firstReports).toMatchObject({
      overview: {
        data: {
          totals: { playerLoads: 4, launchAttempts: 16, successfulLoads: 12, gameStarts: 1 },
        },
      },
    });

    // All-time plays are the capped successful loads; scores come from the same summaries.
    const games = await database.client.game.findMany({
      where: { id: { in: [ids.gameA, ids.gameB] } },
      select: {
        id: true,
        playsCount: true,
        popularityScore: true,
        trendingScore: true,
        hasHotBadge: true,
        hasTopBadge: true,
      },
    });
    const byId = new Map(games.map((game) => [game.id, game]));
    expect(byId.get(ids.gameA)).toMatchObject({
      playsCount: 11n,
      popularityScore: 2,
      hasHotBadge: true,
      hasTopBadge: true,
    });
    // Today: 2 visitors + 3 × 1 favourite; yesterday: (1 + 3 × 1) at half weight after two days.
    expect(byId.get(ids.gameA)?.trendingScore).toBeCloseTo(5 + 4 * 0.5 ** (1 / 2), 10);
    expect(byId.get(ids.gameB)).toMatchObject({ playsCount: 1n, popularityScore: 1 });
    expect(byId.get(ids.gameB)?.trendingScore).toBeCloseTo(0.5 ** (1 / 2), 10);
  });

  it('running the rollup and the final run again changes no number, and adds no play', async () => {
    const now = new Date();
    const afterBothDays = new Date(`${addDays(today, 1)}T00:20:00.000Z`);
    const rankings = rankingsApi();
    for (let round = 0; round < 2; round += 1) {
      for (const date of [yesterday, today]) {
        await run(rollupDailyStatisticsJob, { now, payload: { date } });
      }
      const again = await run(finaliseDailyStatisticsJob, {
        now: afterBothDays,
        internalApi: rankings.api,
      });
      expect(again.filter((line) => line.msg === 'daily statistics finalised')).toEqual([]);
      for (const date of [yesterday, today]) {
        await run(finaliseDailyStatisticsJob, {
          now: afterBothDays,
          payload: { date },
          internalApi: rankings.api,
        });
      }
      const scores = await run(computeTrendingJob, { now, internalApi: rankings.api });
      expect(scores.find((line) => line.msg === 'game scores computed')?.changed).toBe(0);
    }

    expect(await readAllReports()).toEqual(firstReports);
    expect(await readAllReports()).toEqual(expectedReports());
    const plays = await database.client.game.findMany({
      where: { id: { in: [ids.gameA, ids.gameB] } },
      select: { id: true, playsCount: true },
      orderBy: { title: 'asc' },
    });
    expect(plays).toEqual([
      { id: ids.gameA, playsCount: 11n },
      { id: ids.gameB, playsCount: 1n },
    ]);
  });
});
