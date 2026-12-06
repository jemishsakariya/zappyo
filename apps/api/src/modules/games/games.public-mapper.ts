/**
 * Turns a published game row into the public game resource (`PublicGameSchema`, decision BE-0011). Only
 * this file decides what the public sees of a game; games.public-mapper.test.ts checks that no internal
 * field gets through.
 */
import type { PublicUrls } from '@zappyo/storage';
import {
  DEFAULT_RUNTIME_CONFIG,
  GamePermissionSchema,
  GameSandboxFlagSchema,
  RuntimeParametersSchema,
  SdkCapabilitySchema,
  SupportedDeviceSchema,
  type GamePlay,
  type GameType,
  type IntegrationMethod,
  type PublicGame,
  type SupportedDevice,
} from '@zappyo/validation';
import type { z } from 'zod';

import { mainUrlOf, variantsOf } from '../../common/media/media-urls.js';
import type { PublicGameRow } from './games.public-repository.js';

type Urls = Pick<PublicUrls, 'media'>;

/** Engines that cannot draw without WebGL. Phaser and plain HTML5 games can fall back to a 2D canvas. */
export const ENGINES_NEEDING_WEBGL: readonly GameType[] = [
  'UNITY_WEBGL',
  'GODOT',
  'PLAYCANVAS',
  'THREEJS',
];

/** The values of a stored list that match the schema; anything else is left out. */
function valuesOf<Value>(values: readonly string[], schema: z.ZodType<Value>): Value[] {
  return values.flatMap((value) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}

/** The engine; a game whose type was never detected plays as its method's usual kind. */
export function engineOf(gameType: GameType | null, method: IntegrationMethod): GameType {
  if (gameType !== null) {
    return gameType;
  }
  if (method === 'EXTERNAL_URL') {
    return 'EXTERNAL_IFRAME';
  }
  return method === 'CUSTOM' ? 'CUSTOM' : 'HTML5';
}

function imageUrlOf(row: PublicGameRow, role: string, publicUrls: Urls): string | null {
  const item = row.media.find((media) => media.role === role);
  return item === undefined ? null : mainUrlOf(variantsOf(item.mediaAsset, publicUrls));
}

/** How to play the game, or `null` when it has nothing to play (no ready build with files, no URL). */
export function toGamePlay(row: PublicGameRow): GamePlay | null {
  const runtime = row.runtimeConfig ?? DEFAULT_RUNTIME_CONFIG;
  const devices = valuesOf<SupportedDevice>(row.supportedDevices, SupportedDeviceSchema);
  const engine = engineOf(row.gameType, row.integrationMethod);
  const parameters = RuntimeParametersSchema.safeParse(runtime.runtimeParameters);
  const common = {
    gameKey: row.gameKey,
    engine,
    aspectRatio: runtime.aspectRatio,
    orientation: runtime.orientation,
    supportedDevices: runtime.isDesktopOnly
      ? devices.filter((device) => device === 'DESKTOP')
      : devices,
    isFullscreenAllowed: runtime.isFullscreenAllowed,
    requiresKeyboard: runtime.isDesktopOnly,
    requiresWebGL: ENGINES_NEEDING_WEBGL.includes(engine),
    permissions: valuesOf(runtime.iframePermissions, GamePermissionSchema),
    sandboxFlags: valuesOf(runtime.sandboxFlags, GameSandboxFlagSchema),
    isCrossOriginIsolated: runtime.isCrossOriginIsolated,
    capabilities: valuesOf(runtime.sdkCapabilities, SdkCapabilitySchema),
    loadingTimeoutSeconds: runtime.loadingTimeoutSeconds,
    minMemoryMb: runtime.minMemoryMb,
  };

  if (row.integrationMethod === 'EXTERNAL_URL') {
    return row.externalUrl === null
      ? null
      : { ...common, integrationMethod: 'EXTERNAL_URL', externalUrl: row.externalUrl };
  }
  const build = row.activeBuild;
  if (
    build === null ||
    build.status !== 'READY' ||
    build.filesDeletedAt !== null ||
    build.entryPoint === null
  ) {
    return null;
  }
  return {
    ...common,
    integrationMethod: row.integrationMethod,
    buildId: build.id,
    entryPoint: build.entryPoint,
    runtimeParameters: parameters.success ? parameters.data : {},
  };
}

/** The public game, or `null` when it has nothing to play. */
export function toPublicGame(row: PublicGameRow, publicUrls: Urls): PublicGame | null {
  const play = toGamePlay(row);
  if (play === null) {
    return null;
  }
  const category = row.primaryCategory;
  return {
    slug: row.slug,
    title: row.title,
    shortDescription: row.shortDescription,
    iconUrl: imageUrlOf(row, 'ICON', publicUrls),
    artworkUrl: imageUrlOf(row, 'THUMBNAIL', publicUrls),
    primaryCategory:
      category === null || !category.isVisible
        ? null
        : { slug: category.slug, name: category.name },
    play,
  };
}
