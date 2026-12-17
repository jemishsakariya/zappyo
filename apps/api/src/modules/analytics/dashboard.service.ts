/**
 * The admin dashboard (kyp/backend/api-design.md, analytics; P2-BE-25): games per status, builds in
 * progress, failed builds and the newest builds. Games in the bin and builds whose files were deleted are
 * left out, so the numbers match the games list and what an admin can still act on. The newest builds name
 * their games, so they are only given to an admin who may see games (`games.view`); the counts need only
 * `dashboard.view`. Phase 7 (P7-BE-08) adds activity, pending submissions, queues, storage, recent activity
 * and the ad status; until that step is built they are `null`, as for an admin who may not see them.
 */
import {
  AdminDashboardSchema,
  BUILD_STATUSES_FAILED,
  BUILD_STATUSES_IN_PROGRESS,
  DASHBOARD_RECENT_BUILDS,
  GAME_STATUSES,
  type AdminDashboard,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { DashboardRepository } from './dashboard.repository.js';

export interface DashboardService {
  get(actor: AdminSessionContext): Promise<AdminDashboard>;
}

export function createDashboardService({
  repository,
}: {
  repository: DashboardRepository;
}): DashboardService {
  return {
    async get(actor) {
      const mayListBuilds = actor.permissions.includes('games.view');
      const [groups, buildsInProgress, buildsFailed, recentBuilds] = await Promise.all([
        repository.countGamesByStatus(),
        repository.countBuilds(BUILD_STATUSES_IN_PROGRESS),
        repository.countBuilds(BUILD_STATUSES_FAILED),
        mayListBuilds ? repository.findRecentBuilds(DASHBOARD_RECENT_BUILDS) : null,
      ]);
      const countOf = new Map(groups.map((group) => [group.status, group.count]));
      return {
        // Every status, also those no game has.
        gamesByStatus: AdminDashboardSchema.shape.gamesByStatus.parse(
          Object.fromEntries(GAME_STATUSES.map((status) => [status, countOf.get(status) ?? 0])),
        ),
        buildsInProgress,
        buildsFailed,
        recentBuilds:
          recentBuilds?.map((build) => ({
            id: build.id,
            gameId: build.gameId,
            gameTitle: build.game.title,
            versionNumber: build.versionNumber,
            status: build.status,
            createdAt: build.createdAt.toISOString(),
          })) ?? null,
        // P7-BE-08 fills these from the summaries, the queues, the storage snapshot and the audit log.
        activity: null,
        pendingSubmissions: null,
        queues: null,
        storage: null,
        recentActivity: null,
        ads: null,
      };
    },
  };
}
