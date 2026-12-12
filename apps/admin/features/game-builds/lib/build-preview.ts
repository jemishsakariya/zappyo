import type { HostedPlayableGame } from '@zappyo/game-adapters';
import {
  commonGamePlay,
  type AdminBuild,
  type AdminGame,
  type GameMediaRole,
  type RuntimeConfig,
  SUPPORTED_DEVICES,
} from '@zappyo/validation';

/*
 * The private preview of a build (kyp/adminpanel/game-management-flow.md Step 4): which builds can be
 * previewed, the player's game for one, and when to ask for a new preview address.
 */

/** A preview address lasts 15 minutes; a new one is asked for this long before the old one ends. */
export const PREVIEW_REFRESH_MARGIN_MS = 60_000;
/** Never ask again sooner than this, even for an address that has (nearly) ended. */
export const MIN_PREVIEW_REFRESH_MS = 5_000;

/** Only a `READY` build whose files are kept can be played; the API answers `409` for any other. */
export function isPreviewable(
  build: Pick<AdminBuild, 'status' | 'filesDeletedAt' | 'entryPoint'>,
): boolean {
  return build.status === 'READY' && build.filesDeletedAt === null && build.entryPoint !== null;
}

/** Milliseconds until the preview address should be replaced, one minute before it ends. */
export function previewRefreshDelay(expiresAt: string, now: number): number {
  return Math.max(MIN_PREVIEW_REFRESH_MS, Date.parse(expiresAt) - now - PREVIEW_REFRESH_MARGIN_MS);
}

function imageUrlOf(game: AdminGame, role: GameMediaRole): string | null {
  return game.media.find((item) => item.role === role)?.asset.url ?? null;
}

/**
 * The player's game for one build: the game's own player settings, as the website will use them once this
 * build is live (`commonGamePlay`), with this build and its engine. A game with no devices chosen yet (a
 * new draft; publishing needs at least one) is previewed as playable on every device. `null` for an
 * external game, which has no builds to preview, and for a build that cannot be played.
 */
export function toPreviewGame(
  game: AdminGame,
  runtime: RuntimeConfig,
  build: AdminBuild,
): HostedPlayableGame | null {
  const method = game.integrationMethod;
  if (method === 'EXTERNAL_URL' || build.entryPoint === null || !isPreviewable(build)) {
    return null;
  }
  return {
    ...commonGamePlay({
      gameKey: game.gameKey,
      gameType: build.gameTypeOverride ?? build.detectedGameType,
      integrationMethod: method,
      supportedDevices:
        game.supportedDevices.length === 0 ? SUPPORTED_DEVICES : game.supportedDevices,
      runtime,
    }),
    integrationMethod: method,
    buildId: build.id,
    entryPoint: build.entryPoint,
    runtimeParameters: runtime.runtimeParameters,
    title: game.title,
    iconUrl: imageUrlOf(game, 'ICON'),
    artworkUrl: imageUrlOf(game, 'THUMBNAIL'),
  };
}
