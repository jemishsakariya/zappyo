import {
  AdminDashboardSchema,
  GAME_STATUSES,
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
    ...overrides,
  };
}

/** Nothing to count yet: no game and no build. */
export function emptyDashboard(recentBuilds: AdminDashboard['recentBuilds'] = []): AdminDashboard {
  return { gamesByStatus: gameCounts(), buildsInProgress: 0, buildsFailed: 0, recentBuilds };
}
