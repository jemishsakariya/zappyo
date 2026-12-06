/**
 * Queries for the proxy's checks (origin-check.service.ts). Read only. Each query fetches, in one round
 * trip, everything one decision needs: the game's state, the build and the runtime configuration fields
 * that become headers.
 */
import type { DatabaseClient } from '@zappyo/database';

const HEADER_CONFIG_SELECT = {
  isFullscreenAllowed: true,
  iframePermissions: true,
  isCrossOriginIsolated: true,
  networkAllowlist: true,
  extraHeaders: true,
} as const;

async function findPublishedGame(database: DatabaseClient, gameKey: string) {
  return database.game.findUnique({
    where: { gameKey },
    select: {
      status: true,
      isDisabled: true,
      deletedAt: true,
      activeBuildId: true,
      activeBuild: { select: { status: true, filesDeletedAt: true } },
      runtimeConfig: { select: HEADER_CONFIG_SELECT },
    },
  });
}

async function findPreviewBuild(database: DatabaseClient, gameKey: string, buildId: string) {
  return database.gameBuild.findFirst({
    where: { id: buildId, game: { gameKey } },
    select: {
      status: true,
      filesDeletedAt: true,
      game: { select: { deletedAt: true, runtimeConfig: { select: HEADER_CONFIG_SELECT } } },
    },
  });
}

export type OriginGameRow = NonNullable<Awaited<ReturnType<typeof findPublishedGame>>>;
export type PreviewBuildRow = NonNullable<Awaited<ReturnType<typeof findPreviewBuild>>>;
export type HeaderConfigRow = NonNullable<OriginGameRow['runtimeConfig']>;

export interface OriginCheckRepository {
  /** The game with this key, whatever its state, with its active build and header settings. */
  findGameByKey(gameKey: string): Promise<OriginGameRow | null>;
  /** The build, only if it belongs to the game with this key. */
  findPreviewBuild(gameKey: string, buildId: string): Promise<PreviewBuildRow | null>;
  /** An admin account that may still use what it was given: active and not deleted. */
  isActiveAdmin(adminUserId: string): Promise<boolean>;
}

export function createOriginCheckRepository(database: DatabaseClient): OriginCheckRepository {
  return {
    findGameByKey: async (gameKey) => findPublishedGame(database, gameKey),
    findPreviewBuild: async (gameKey, buildId) => findPreviewBuild(database, gameKey, buildId),
    async isActiveAdmin(adminUserId) {
      const count = await database.adminUser.count({
        where: { id: adminUserId, isActive: true, deletedAt: null },
      });
      return count > 0;
    },
  };
}
