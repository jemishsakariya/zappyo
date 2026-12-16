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

async function findSubmissionPreview(
  database: DatabaseClient,
  previewKey: string,
  buildId: string,
) {
  return database.submissionFile.findFirst({
    where: { previewBuildId: buildId, role: 'GAME_ZIP', submission: { previewKey } },
    select: {
      scanStatus: true,
      previewStatus: true,
      filesDeletedAt: true,
      scanResult: true,
      submission: { select: { id: true, status: true } },
    },
  });
}

export type SubmissionPreviewRow = NonNullable<Awaited<ReturnType<typeof findSubmissionPreview>>>;
export type OriginGameRow = NonNullable<Awaited<ReturnType<typeof findPublishedGame>>>;
export type PreviewBuildRow = NonNullable<Awaited<ReturnType<typeof findPreviewBuild>>>;
export type HeaderConfigRow = NonNullable<OriginGameRow['runtimeConfig']>;

export interface OriginCheckRepository {
  /** The game with this key, whatever its state, with its active build and header settings. */
  findGameByKey(gameKey: string): Promise<OriginGameRow | null>;
  /** The build, only if it belongs to the game with this key. */
  findPreviewBuild(gameKey: string, buildId: string): Promise<PreviewBuildRow | null>;
  /** A submission's game ZIP whose preview build this is, only if the submission has this preview key. */
  findSubmissionPreview(previewKey: string, buildId: string): Promise<SubmissionPreviewRow | null>;
  /** An admin account that may still use what it was given: active and not deleted. */
  isActiveAdmin(adminUserId: string): Promise<boolean>;
}

export function createOriginCheckRepository(database: DatabaseClient): OriginCheckRepository {
  return {
    findGameByKey: async (gameKey) => findPublishedGame(database, gameKey),
    findPreviewBuild: async (gameKey, buildId) => findPreviewBuild(database, gameKey, buildId),
    findSubmissionPreview: async (previewKey, buildId) =>
      findSubmissionPreview(database, previewKey, buildId),
    async isActiveAdmin(adminUserId) {
      const count = await database.adminUser.count({
        where: { id: adminUserId, isActive: true, deletedAt: null },
      });
      return count > 0;
    },
  };
}
