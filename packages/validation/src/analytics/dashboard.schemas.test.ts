import { describe, expect, it } from 'vitest';

import { BUILD_STATUSES, GAME_STATUSES } from '../common/statuses.js';
import {
  AdminDashboardSchema,
  BUILD_STATUSES_FAILED,
  BUILD_STATUSES_IN_PROGRESS,
  DASHBOARD_RECENT_BUILDS,
} from './dashboard.schemas.js';

const ID = '0190f0f0-0000-7000-8000-00000000000a';
const allZero = Object.fromEntries(GAME_STATUSES.map((status) => [status, 0]));
const build = {
  id: ID,
  gameId: ID,
  gameTitle: 'Car Racing',
  versionNumber: 1,
  status: 'READY',
  createdAt: '2026-12-06T10:00:00.000Z',
};

describe('AdminDashboardSchema', () => {
  it('needs a count for every game status', () => {
    const body = { gamesByStatus: allZero, buildsInProgress: 0, buildsFailed: 0, recentBuilds: [] };
    expect(AdminDashboardSchema.safeParse(body).success).toBe(true);
    const { DRAFT: _draft, ...missingDraft } = allZero;
    expect(AdminDashboardSchema.safeParse({ ...body, gamesByStatus: missingDraft }).success).toBe(
      false,
    );
  });

  it('lists at most the newest builds, or null for an admin who may not see games', () => {
    const body = { gamesByStatus: allZero, buildsInProgress: 1, buildsFailed: 2 };
    expect(AdminDashboardSchema.safeParse({ ...body, recentBuilds: null }).success).toBe(true);
    const builds = (count: number) => Array.from({ length: count }, () => build);
    expect(
      AdminDashboardSchema.safeParse({ ...body, recentBuilds: builds(DASHBOARD_RECENT_BUILDS) })
        .success,
    ).toBe(true);
    expect(
      AdminDashboardSchema.safeParse({ ...body, recentBuilds: builds(DASHBOARD_RECENT_BUILDS + 1) })
        .success,
    ).toBe(false);
  });

  it('counts each unfinished build status in exactly one number, or none when it is READY', () => {
    const counted: string[] = [...BUILD_STATUSES_IN_PROGRESS, ...BUILD_STATUSES_FAILED];
    expect(new Set(counted).size).toBe(counted.length);
    expect(BUILD_STATUSES.filter((status) => !counted.includes(status))).toEqual(['READY']);
  });
});
