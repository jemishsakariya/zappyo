/**
 * The database read behind the public game resource (decision BE-0011). It selects only the columns the
 * public mapper may show, so an internal field cannot reach a public answer by accident.
 */
import type { DatabaseClient } from '@zappyo/database';

/** The media roles the minimal game page shows. */
export const PUBLIC_GAME_MEDIA_ROLES = ['ICON', 'THUMBNAIL'] as const;

async function findPublishedBySlug(database: DatabaseClient, slug: string) {
  return database.game.findFirst({
    where: { slug, status: 'PUBLISHED', deletedAt: null, isDisabled: false },
    select: {
      slug: true,
      title: true,
      shortDescription: true,
      gameKey: true,
      integrationMethod: true,
      gameType: true,
      externalUrl: true,
      supportedDevices: true,
      primaryCategory: { select: { slug: true, name: true, isVisible: true } },
      activeBuild: { select: { id: true, entryPoint: true, status: true, filesDeletedAt: true } },
      runtimeConfig: {
        select: {
          aspectRatio: true,
          orientation: true,
          isFullscreenAllowed: true,
          isDesktopOnly: true,
          loadingTimeoutSeconds: true,
          iframePermissions: true,
          sandboxFlags: true,
          isCrossOriginIsolated: true,
          runtimeParameters: true,
          sdkCapabilities: true,
          minMemoryMb: true,
        },
      },
      media: {
        where: { role: { in: [...PUBLIC_GAME_MEDIA_ROLES] }, mediaAsset: { status: 'READY' } },
        select: { role: true, mediaAsset: { select: { variants: true } } },
      },
    },
  });
}

export type PublicGameRow = NonNullable<Awaited<ReturnType<typeof findPublishedBySlug>>>;

export interface PublicGamesRepository {
  /** A published game that is not in the bin and not disabled, or `null`. */
  findPublishedBySlug(database: DatabaseClient, slug: string): Promise<PublicGameRow | null>;
}

export function createPublicGamesRepository(): PublicGamesRepository {
  return { findPublishedBySlug };
}
