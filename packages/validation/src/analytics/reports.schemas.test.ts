import { describe, expect, it } from 'vitest';

import {
  AnalyticsGameQuerySchema,
  AnalyticsGamesQuerySchema,
  AnalyticsMetricsSchema,
  AnalyticsOverviewSchema,
  AnalyticsReportQuerySchema,
  AnalyticsSearchQueriesQuerySchema,
  analyticsRates,
} from './reports.schemas.js';

const GAME_ID = '0190f0f0-0000-7000-8000-00000000000a';
const RANGE = { from: '2026-12-01', to: '2026-12-17' };

const ZERO_METRICS = {
  pageViews: 0,
  estimatedVisitors: 0,
  playerLoads: 0,
  launchAttempts: 0,
  successfulLoads: 0,
  successfulLoadsSdkReady: 0,
  failedLoads: 0,
  failedLoadsByReason: { TIMEOUT: 0, FRAME_FAILED: 0, GAME_ERROR: 0 },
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
};

describe('report queries', () => {
  it('take a range and every filter of analytics.md section 7', () => {
    expect(
      AnalyticsReportQuerySchema.parse({
        ...RANGE,
        gameId: GAME_ID,
        categoryId: GAME_ID,
        device: 'MOBILE',
        country: 'DE',
        trafficSource: 'SEARCH_ENGINE',
        gameType: 'UNITY_WEBGL',
      }),
    ).toMatchObject({ device: 'MOBILE', country: 'DE' });
    expect(AnalyticsReportQuerySchema.safeParse({ ...RANGE, country: 'OTHER' }).success).toBe(true);
    expect(AnalyticsReportQuerySchema.safeParse({ ...RANGE, country: 'Germany' }).success).toBe(
      false,
    );
    expect(AnalyticsReportQuerySchema.safeParse({ ...RANGE, device: 'phone' }).success).toBe(false);
  });

  it('refuse more than 366 days and a start after the end, on every report', () => {
    const tooLong = { from: '2025-01-01', to: '2026-12-17' };
    const reversed = { from: '2026-12-17', to: '2026-12-01' };
    for (const schema of [
      AnalyticsReportQuerySchema,
      AnalyticsGamesQuerySchema,
      AnalyticsGameQuerySchema,
      AnalyticsSearchQueriesQuerySchema,
    ]) {
      expect(schema.safeParse(RANGE).success).toBe(true);
      expect(schema.safeParse(tooLong).success).toBe(false);
      expect(schema.safeParse(reversed).success).toBe(false);
    }
  });

  it('page and sort the per-game report on the server', () => {
    expect(AnalyticsGamesQuerySchema.parse(RANGE)).toMatchObject({
      page: 1,
      pageSize: 24,
      sort: '-launchAttempts',
    });
    expect(
      AnalyticsGamesQuerySchema.parse({ ...RANGE, sort: '-failureRate', page: '2' }),
    ).toMatchObject({ page: 2, sort: '-failureRate' });
    expect(AnalyticsGamesQuerySchema.safeParse({ ...RANGE, sort: 'revenue' }).success).toBe(false);
  });

  it('cap the search report lists', () => {
    expect(AnalyticsSearchQueriesQuerySchema.parse(RANGE).limit).toBe(50);
    expect(AnalyticsSearchQueriesQuerySchema.safeParse({ ...RANGE, limit: '101' }).success).toBe(
      false,
    );
  });
});

describe('analyticsRates', () => {
  it('derives failure rate, average load time and session length from sums and counts', () => {
    expect(
      analyticsRates({
        launchAttempts: 200,
        failedLoads: 10,
        loadTimeMsSum: 9_000,
        loadTimeCount: 6,
        sessions: 4,
        sessionSeconds: 1_000,
      }),
    ).toEqual({ failureRate: 0.05, averageLoadMs: 1_500, averageSessionSeconds: 250 });
  });

  it('gives null, never a made-up number, when there is nothing to divide by', () => {
    expect(
      analyticsRates({
        launchAttempts: 0,
        failedLoads: 0,
        loadTimeMsSum: 0,
        loadTimeCount: 0,
        sessions: 0,
        sessionSeconds: 0,
      }),
    ).toEqual({ failureRate: null, averageLoadMs: null, averageSessionSeconds: null });
  });
});

describe('report responses', () => {
  it('need every failure reason and a rate between 0 and 1', () => {
    expect(AnalyticsMetricsSchema.safeParse(ZERO_METRICS).success).toBe(true);
    expect(
      AnalyticsMetricsSchema.safeParse({ ...ZERO_METRICS, failedLoadsByReason: { TIMEOUT: 0 } })
        .success,
    ).toBe(false);
    expect(AnalyticsMetricsSchema.safeParse({ ...ZERO_METRICS, failureRate: 1.5 }).success).toBe(
      false,
    );
  });

  it('name visitors as estimates, and give searches as null when a game filter applies', () => {
    expect(Object.keys(AnalyticsMetricsSchema.shape)).toContain('estimatedVisitors');
    expect(Object.keys(AnalyticsMetricsSchema.shape)).not.toContain('visitors');
    const totals = { ...ZERO_METRICS, searches: null };
    expect(
      AnalyticsOverviewSchema.safeParse({
        range: RANGE,
        totals,
        days: [{ ...totals, date: '2026-12-01' }],
      }).success,
    ).toBe(true);
  });
});
