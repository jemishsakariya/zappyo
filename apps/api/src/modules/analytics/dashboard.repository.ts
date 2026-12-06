/** Database reads of the admin dashboard (P2-BE-25). Read-only; every count leaves out the bin. */
import type { DatabaseClient } from '@zappyo/database';
import type { BuildStatus, GameStatus } from '@zappyo/validation';

export interface RecentBuildRow {
  id: string;
  gameId: string;
  versionNumber: number;
  status: BuildStatus;
  createdAt: Date;
  game: { title: string };
}

export interface DashboardRepository {
  /** Games not in the bin, per status; a status no game has is missing. */
  countGamesByStatus(): Promise<Array<{ status: GameStatus; count: number }>>;
  /** Builds in these statuses whose files are not deleted and whose game is not in the bin. */
  countBuilds(statuses: readonly BuildStatus[]): Promise<number>;
  /** The newest such builds of any status, newest first. */
  findRecentBuilds(limit: number): Promise<RecentBuildRow[]>;
}

/** The builds the dashboard looks at: files kept, game not in the bin. */
const LIVE_BUILDS = { filesDeletedAt: null, game: { deletedAt: null } } as const;

export function createDashboardRepository(database: DatabaseClient): DashboardRepository {
  return {
    async countGamesByStatus() {
      const groups = await database.game.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true },
      });
      return groups.map((group) => ({ status: group.status, count: group._count._all }));
    },

    async countBuilds(statuses) {
      return database.gameBuild.count({ where: { ...LIVE_BUILDS, status: { in: [...statuses] } } });
    },

    async findRecentBuilds(limit) {
      return database.gameBuild.findMany({
        where: LIVE_BUILDS,
        select: {
          id: true,
          gameId: true,
          versionNumber: true,
          status: true,
          createdAt: true,
          game: { select: { title: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
      });
    },
  };
}
