/** Database reads for the System screens: failed builds and the newest storage snapshot. */
import type { DatabaseClient } from '@zappyo/database';

import type { PageWindow } from '../../common/http/paginate.js';

/**
 * Builds that ended `FAILED` or `REJECTED`, as the dashboard counts them: not builds whose files were deleted
 * and not builds of games in the bin.
 */
const FAILED_BUILD_WHERE = {
  status: { in: ['FAILED' as const, 'REJECTED' as const] },
  filesDeletedAt: null,
  game: { deletedAt: null },
};

const FAILED_BUILD_SELECT = {
  id: true,
  versionNumber: true,
  status: true,
  errorCode: true,
  errorMessage: true,
  createdAt: true,
  updatedAt: true,
  game: { select: { id: true, title: true, slug: true } },
} as const;

async function findFailedBuildPage(database: DatabaseClient, window: PageWindow) {
  return database.gameBuild.findMany({
    where: FAILED_BUILD_WHERE,
    select: FAILED_BUILD_SELECT,
    // The most recent failure first.
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    skip: window.skip,
    take: window.take,
  });
}

async function findLatestSnapshot(database: DatabaseClient) {
  return database.storageUsageSnapshot.findFirst({ orderBy: { date: 'desc' } });
}

export type FailedBuildRow = Awaited<ReturnType<typeof findFailedBuildPage>>[number];
export type StorageSnapshotRow = NonNullable<Awaited<ReturnType<typeof findLatestSnapshot>>>;

export interface SystemRepository {
  listFailedBuilds(window: PageWindow): Promise<{ items: FailedBuildRow[]; total: number }>;
  /** The newest `measure-storage-usage` snapshot, or `null` before the first run. */
  findLatestSnapshot(): Promise<StorageSnapshotRow | null>;
}

export function createSystemRepository(database: DatabaseClient): SystemRepository {
  return {
    async listFailedBuilds(window) {
      const [items, total] = await Promise.all([
        findFailedBuildPage(database, window),
        database.gameBuild.count({ where: FAILED_BUILD_WHERE }),
      ]);
      return { items, total };
    },

    findLatestSnapshot: () => findLatestSnapshot(database),
  };
}
