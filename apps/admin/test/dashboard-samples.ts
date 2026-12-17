import {
  AdminDashboardSchema,
  GAME_STATUSES,
  QUEUE_NAMES,
  type AdminDashboard,
  type GameStatus,
} from '@zappyo/validation';

export const DASHBOARD_GAME_ID = '01900000-0000-7000-8000-0000000000b1';
export const DASHBOARD_BUILD_ID = '01900000-0000-7000-8000-0000000000c1';

/** Games by status: every status at 0 except those given. */
export function gameCounts(
  set: Partial<Record<GameStatus, number>> = {},
): AdminDashboard['gamesByStatus'] {
  return AdminDashboardSchema.shape.gamesByStatus.parse({
    ...Object.fromEntries(GAME_STATUSES.map((status) => [status, 0])),
    ...set,
  });
}

/** The Phase 7 parts as an admin without any of their permissions sees them. */
export const PHASE_7_DASHBOARD_PARTS = {
  activity: null,
  pendingSubmissions: null,
  queues: null,
  storage: null,
  recentActivity: null,
  ads: null,
  unavailable: [],
} satisfies Partial<AdminDashboard>;

/** `GET /v1/admin/dashboard` as an admin with `games.view` sees it: four games, three builds, one listed. */
export function sampleDashboard(overrides: Partial<AdminDashboard> = {}): AdminDashboard {
  return {
    gamesByStatus: gameCounts({ DRAFT: 3, PUBLISHED: 1 }),
    buildsInProgress: 2,
    buildsFailed: 1,
    recentBuilds: [
      {
        id: DASHBOARD_BUILD_ID,
        gameId: DASHBOARD_GAME_ID,
        gameTitle: 'Car Racing',
        versionNumber: 2,
        status: 'READY',
        createdAt: '2026-12-12T09:30:00.000Z',
      },
    ],
    ...PHASE_7_DASHBOARD_PARTS,
    ...overrides,
  };
}

/** Nothing to count yet: no game and no build. */
export function emptyDashboard(recentBuilds: AdminDashboard['recentBuilds'] = []): AdminDashboard {
  return {
    gamesByStatus: gameCounts(),
    buildsInProgress: 0,
    buildsFailed: 0,
    recentBuilds,
    ...PHASE_7_DASHBOARD_PARTS,
  };
}

export const POPULAR_GAME_ID = '01900000-0000-7000-8000-0000000000d1';
export const AUDIT_ENTRY_ID = '01900000-0000-7000-8000-0000000000e1';

/** Seven days of activity with launches on the first and last day. */
export function sampleActivity(
  overrides: Partial<NonNullable<AdminDashboard['activity']>> = {},
): NonNullable<AdminDashboard['activity']> {
  const dates = [
    '2026-12-11',
    '2026-12-12',
    '2026-12-13',
    '2026-12-14',
    '2026-12-15',
    '2026-12-16',
    '2026-12-17',
  ];
  const launches: Record<string, number> = { '2026-12-11': 8, '2026-12-17': 22 };
  const visitors: Record<string, number> = { '2026-12-11': 40, '2026-12-17': 30 };
  return {
    range: { from: '2026-12-11', to: '2026-12-17' },
    launchAttempts: 30,
    successfulLoads: 18,
    estimatedVisitors: 70,
    days: dates.map((date) => ({
      date,
      launchAttempts: launches[date] ?? 0,
      estimatedVisitors: visitors[date] ?? 0,
    })),
    popularGames: [
      {
        game: { id: POPULAR_GAME_ID, title: 'Car Racing', slug: 'car-racing' },
        launchAttempts: 20,
        estimatedVisitors: 15,
      },
    ],
    ...overrides,
  };
}

/** No provider has reported: the honest waiting state with zero totals. */
export const WAITING_ADS: NonNullable<AdminDashboard['ads']> = {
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
};

/** Every Phase 7 part filled, as an admin with all their permissions sees them. */
export function everyDashboardPart(): Partial<AdminDashboard> {
  return {
    activity: sampleActivity(),
    pendingSubmissions: 2,
    queues: QUEUE_NAMES.map((queue) => ({
      queue,
      waiting: queue === 'email' ? 2 : 0,
      active: 0,
      delayed: queue === 'email' ? 1 : 0,
      failed: queue === 'game-processing' ? 4 : 0,
      completed: 9,
      isPaused: queue === 'maintenance',
    })),
    storage: {
      status: 'MEASURED',
      measuredAt: '2026-12-17T04:15:00.000Z',
      date: '2026-12-17',
      totalBytes: 3 * 1024 * 1024,
      buckets: [
        { bucket: 'quarantine', bytes: 0, objectCount: 0 },
        { bucket: 'games', bytes: 2 * 1024 * 1024, objectCount: 30 },
        { bucket: 'media', bytes: 1024 * 1024, objectCount: 12 },
      ],
    },
    recentActivity: [
      {
        id: AUDIT_ENTRY_ID,
        createdAt: '2026-12-17T09:30:00.000Z',
        admin: { id: DASHBOARD_GAME_ID, displayName: 'Asha Admin', email: 'asha@example.test' },
        action: 'settings.updated',
        entityType: 'settings',
        entityId: 'games',
        summary: 'Saved the games settings',
      },
    ],
    ads: WAITING_ADS,
    unavailable: [],
  };
}
