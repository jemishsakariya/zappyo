import {
  AnalyticsCategoriesReportSchema,
  AnalyticsDevicesReportSchema,
  AnalyticsGameReportSchema,
  AnalyticsGameRowSchema,
  AnalyticsMetricsSchema,
  AnalyticsOverviewSchema,
  AnalyticsSearchQueriesReportSchema,
  AnalyticsTrafficSourcesReportSchema,
  DEVICE_CLASSES,
  TRAFFIC_SOURCES,
  type AnalyticsCategoriesReport,
  type AnalyticsDevicesReport,
  type AnalyticsGameReport,
  type AnalyticsGameRow,
  type AnalyticsMetrics,
  type AnalyticsOverview,
  type AnalyticsSearchQueriesReport,
  type AnalyticsTrafficSourcesReport,
} from '@zappyo/validation';

/*
 * Samples for the analytics feature tests, each checked with its contract schema so the shapes stay the
 * API's (P7-AD-03 to P7-AD-05).
 */

export const RANGE = { from: '2026-11-17', to: '2026-12-16' };
export const GAME_ID = '01900000-0000-7000-8000-0000000000c1';
export const CATEGORY_ID = '01900000-0000-7000-8000-0000000000c2';

/** Zero everywhere: a period without events. */
export function zeroMetrics(): AnalyticsMetrics {
  return AnalyticsMetricsSchema.parse({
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
  });
}

/** A busy period: 340 launch attempts, 12 of them failed. */
export function busyMetrics(overrides: Partial<AnalyticsMetrics> = {}): AnalyticsMetrics {
  return AnalyticsMetricsSchema.parse({
    ...zeroMetrics(),
    pageViews: 2_400,
    estimatedVisitors: 900,
    playerLoads: 500,
    launchAttempts: 340,
    successfulLoads: 328,
    successfulLoadsSdkReady: 200,
    failedLoads: 12,
    failedLoadsByReason: { TIMEOUT: 9, FRAME_FAILED: 0, GAME_ERROR: 3 },
    sessions: 300,
    sessionSeconds: 36_000,
    gameStarts: 150,
    favoritesAdded: 40,
    likes: 30,
    dislikes: 5,
    failureRate: 12 / 340,
    averageLoadMs: 2_350,
    averageSessionSeconds: 120,
    ...overrides,
  });
}

/** The overview: three days, the middle one busy. */
export function sampleOverview(busy = true): AnalyticsOverview {
  const day = (date: string, metrics: AnalyticsMetrics) => ({ ...metrics, date, searches: 0 });
  const totals = busy ? busyMetrics() : zeroMetrics();
  return AnalyticsOverviewSchema.parse({
    range: RANGE,
    totals: { ...totals, searches: busy ? 80 : 0 },
    days: [
      day('2026-12-14', zeroMetrics()),
      day('2026-12-15', totals),
      day('2026-12-16', zeroMetrics()),
    ],
  });
}

export function sampleGameRow(overrides: Partial<AnalyticsGameRow> = {}): AnalyticsGameRow {
  return AnalyticsGameRowSchema.parse({
    ...busyMetrics(),
    game: { id: GAME_ID, title: 'Car Racing', slug: 'car-racing', gameType: 'HTML5' },
    ...overrides,
  });
}

export function sampleGameReport(): AnalyticsGameReport {
  return AnalyticsGameReportSchema.parse({
    range: RANGE,
    game: { id: GAME_ID, title: 'Car Racing', slug: 'car-racing', gameType: 'HTML5' },
    totals: busyMetrics(),
    days: [
      { ...zeroMetrics(), date: '2026-12-15' },
      { ...busyMetrics(), date: '2026-12-16' },
    ],
  });
}

export function sampleCategories(): AnalyticsCategoriesReport {
  return AnalyticsCategoriesReportSchema.parse({
    range: RANGE,
    rows: [
      {
        ...busyMetrics(),
        category: { id: CATEGORY_ID, name: 'Racing', slug: 'racing' },
        categoryViews: 75,
      },
    ],
  });
}

export function sampleDevices(): AnalyticsDevicesReport {
  return AnalyticsDevicesReportSchema.parse({
    range: RANGE,
    rows: DEVICE_CLASSES.map((device) => ({
      ...(device === 'MOBILE' ? busyMetrics() : zeroMetrics()),
      device,
    })),
  });
}

export function sampleTrafficSources(): AnalyticsTrafficSourcesReport {
  return AnalyticsTrafficSourcesReportSchema.parse({
    range: RANGE,
    rows: TRAFFIC_SOURCES.map((trafficSource) => ({
      ...(trafficSource === 'SEARCH_ENGINE' ? busyMetrics() : zeroMetrics()),
      trafficSource,
    })),
  });
}

export function sampleSearchQueries(): AnalyticsSearchQueriesReport {
  return AnalyticsSearchQueriesReportSchema.parse({
    range: RANGE,
    totalSearches: 80,
    topTerms: [
      { query: 'racing', searches: 50, zeroResultSearches: 0 },
      { query: '<b>moto</b>', searches: 5, zeroResultSearches: 5 },
    ],
    zeroResultTerms: [{ query: '<b>moto</b>', searches: 5, zeroResultSearches: 5 }],
  });
}
