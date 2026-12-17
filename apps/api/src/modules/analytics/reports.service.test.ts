import { describe, expect, it } from 'vitest';

import type { GameSums } from './reports.repository.js';
import { datesOf, metricsOf } from './reports.service.js';

const NO_NUMBERS: GameSums = {
  pageViews: 0,
  uniqueVisitors: 0,
  playerLoads: 0,
  launchAttempts: 0,
  successfulLoads: 0,
  successfulLoadsSdkReady: 0,
  failedLoads: 0,
  failedLoadsTimeout: 0,
  failedLoadsFrameFailed: 0,
  failedLoadsGameError: 0,
  loadTimeMsSum: 0,
  loadTimeCount: 0,
  sessions: 0,
  sessionSeconds: 0,
  gameStarts: 0,
  gameOvers: 0,
  favoritesAdded: 0,
  likes: 0,
  dislikes: 0,
};

describe('datesOf', () => {
  it('lists every day of the range, both ends included, across a month end', () => {
    expect(datesOf('2026-11-29', '2026-12-02')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(datesOf('2026-12-17', '2026-12-17')).toEqual(['2026-12-17']);
  });
});

describe('metricsOf', () => {
  it('works the rates out of stored sums, null when there is nothing to divide by', () => {
    expect(metricsOf(NO_NUMBERS, { pageViews: 3, uniqueVisitors: 2 })).toMatchObject({
      pageViews: 3,
      estimatedVisitors: 2,
      failureRate: null,
      averageLoadMs: null,
      averageSessionSeconds: null,
    });
    const busy = {
      ...NO_NUMBERS,
      launchAttempts: 10,
      failedLoads: 2,
      failedLoadsTimeout: 1,
      failedLoadsGameError: 1,
      loadTimeMsSum: 4_000,
      loadTimeCount: 8,
      sessions: 4,
      sessionSeconds: 600,
    };
    expect(metricsOf(busy, busy)).toMatchObject({
      failureRate: 0.2,
      averageLoadMs: 500,
      averageSessionSeconds: 150,
      failedLoadsByReason: { TIMEOUT: 1, FRAME_FAILED: 0, GAME_ERROR: 1 },
    });
  });
});
