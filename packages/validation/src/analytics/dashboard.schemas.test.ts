import { describe, expect, it } from 'vitest';

import { BUILD_STATUSES, GAME_STATUSES } from '../common/statuses.js';
import {
  AdminDashboardQuerySchema,
  AdminDashboardSchema,
  BUILD_STATUSES_FAILED,
  BUILD_STATUSES_IN_PROGRESS,
  DASHBOARD_RECENT_ACTIVITY,
  DASHBOARD_RECENT_BUILDS,
} from './dashboard.schemas.js';

const ID = '0190f0f0-0000-7000-8000-00000000000a';
const allZero = Object.fromEntries(GAME_STATUSES.map((status) => [status, 0]));
/** The Phase 7 parts as an admin with none of their permissions sees them. */
const PHASE_7_HIDDEN = {
  activity: null,
  pendingSubmissions: null,
  queues: null,
  storage: null,
  recentActivity: null,
  ads: null,
  unavailable: [],
};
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
    const body = {
      gamesByStatus: allZero,
      buildsInProgress: 0,
      buildsFailed: 0,
      recentBuilds: [],
      ...PHASE_7_HIDDEN,
    };
    expect(AdminDashboardSchema.safeParse(body).success).toBe(true);
    const { DRAFT: _draft, ...missingDraft } = allZero;
    expect(AdminDashboardSchema.safeParse({ ...body, gamesByStatus: missingDraft }).success).toBe(
      false,
    );
  });

  it('lists at most the newest builds, or null for an admin who may not see games', () => {
    const body = {
      gamesByStatus: allZero,
      buildsInProgress: 1,
      buildsFailed: 2,
      ...PHASE_7_HIDDEN,
    };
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

describe('AdminDashboardQuerySchema', () => {
  it('takes both dates or neither, within the report range rule', () => {
    expect(AdminDashboardQuerySchema.parse({})).toEqual({});
    expect(
      AdminDashboardQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-17' }).success,
    ).toBe(true);
    expect(AdminDashboardQuerySchema.safeParse({ from: '2026-12-01' }).success).toBe(false);
    expect(
      AdminDashboardQuerySchema.safeParse({ from: '2026-12-17', to: '2026-12-01' }).success,
    ).toBe(false);
    expect(
      AdminDashboardQuerySchema.safeParse({ from: '2025-01-01', to: '2026-12-17' }).success,
    ).toBe(false);
  });
});

describe('the Phase 7 dashboard parts', () => {
  const body = {
    gamesByStatus: allZero,
    buildsInProgress: 0,
    buildsFailed: 0,
    recentBuilds: [],
    activity: {
      range: { from: '2026-12-11', to: '2026-12-17' },
      launchAttempts: 12,
      successfulLoads: 10,
      estimatedVisitors: 7,
      days: [{ date: '2026-12-17', launchAttempts: 12, estimatedVisitors: 7 }],
      popularGames: [
        {
          game: { id: ID, title: 'Car Racing', slug: 'car-racing' },
          launchAttempts: 12,
          estimatedVisitors: 7,
        },
      ],
    },
    pendingSubmissions: 2,
    queues: [
      {
        queue: 'email',
        waiting: 0,
        active: 0,
        delayed: 0,
        failed: 1,
        completed: 3,
        isPaused: false,
      },
    ],
    storage: { status: 'NEVER_MEASURED' },
    recentActivity: [],
    ads: {
      status: 'WAITING_FOR_PROVIDER_APPROVAL',
      providers: [],
      currency: null,
      totals: {
        adRequests: 0,
        impressions: 0,
        clicks: 0,
        estimatedEarningsMicros: 0,
        fillRate: null,
        clickThroughRate: null,
        cpmMicros: null,
        rpmMicros: null,
      },
    },
    unavailable: [],
  };

  it('carry activity for a range, the queues, storage and the honest ad state', () => {
    expect(AdminDashboardSchema.safeParse(body).success).toBe(true);
  });

  it('are each null for an admin without their permission, and never left out', () => {
    expect(AdminDashboardSchema.safeParse({ ...body, ...PHASE_7_HIDDEN }).success).toBe(true);
    const { recentActivity: _hidden, ...withoutActivity } = body;
    expect(AdminDashboardSchema.safeParse(withoutActivity).success).toBe(false);
  });

  it('name the parts that could not be read, and only real parts', () => {
    expect(
      AdminDashboardSchema.safeParse({ ...body, queues: null, unavailable: ['queues'] }).success,
    ).toBe(true);
    expect(
      AdminDashboardSchema.safeParse({ ...body, unavailable: ['gamesByStatus'] }).success,
    ).toBe(false);
    const { unavailable: _unavailable, ...withoutList } = body;
    expect(AdminDashboardSchema.safeParse(withoutList).success).toBe(false);
  });

  it('lists at most the newest audit entries', () => {
    const entry = {
      id: ID,
      createdAt: '2026-12-17T10:00:00.000Z',
      admin: null,
      action: 'settings.updated',
      entityType: 'settings',
      entityId: 'analytics',
      summary: 'Saved the analytics settings',
    };
    const entries = (count: number) => Array.from({ length: count }, () => entry);
    expect(
      AdminDashboardSchema.safeParse({
        ...body,
        recentActivity: entries(DASHBOARD_RECENT_ACTIVITY),
      }).success,
    ).toBe(true);
    expect(
      AdminDashboardSchema.safeParse({
        ...body,
        recentActivity: entries(DASHBOARD_RECENT_ACTIVITY + 1),
      }).success,
    ).toBe(false);
  });
});
