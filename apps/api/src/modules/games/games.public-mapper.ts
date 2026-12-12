/**
 * Turns a published game row into the public game resource (`PublicGameSchema`, decision BE-0011). Only
 * this file decides what the public sees of a game; games.public-mapper.test.ts checks that no internal
 * field gets through.
 */
import type { PublicUrls } from '@zappyo/storage';
import {
  commonGamePlay,
  DEFAULT_RUNTIME_CONFIG,
  GamePermissionSchema,
  GameSandboxFlagSchema,
  RuntimeParametersSchema,
  SdkCapabilitySchema,
  SupportedDeviceSchema,
  type GamePlay,
  type PublicGame,
} from '@zappyo/validation';
import type { z } from 'zod';

import { mainUrlOf, variantsOf } from '../../common/media/media-urls.js';
import type { PublicGameRow } from './games.public-repository.js';

type Urls = Pick<PublicUrls, 'media'>;

/** The values of a stored list that match the schema; anything else is left out. */
function valuesOf<Value>(values: readonly string[], schema: z.ZodType<Value>): Value[] {
  return values.flatMap((value) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}

function imageUrlOf(row: PublicGameRow, role: string, publicUrls: Urls): string | null {
  const item = row.media.find((media) => media.role === role);
  return item === undefined ? null : mainUrlOf(variantsOf(item.mediaAsset, publicUrls));
}

/** How to play the game, or `null` when it has nothing to play (no ready build with files, no URL). */
export function toGamePlay(row: PublicGameRow): GamePlay | null {
  const runtime = row.runtimeConfig ?? DEFAULT_RUNTIME_CONFIG;
  const parameters = RuntimeParametersSchema.safeParse(runtime.runtimeParameters);
  const common = commonGamePlay({
    gameKey: row.gameKey,
    gameType: row.gameType,
    integrationMethod: row.integrationMethod,
    supportedDevices: valuesOf(row.supportedDevices, SupportedDeviceSchema),
    runtime: {
      ...runtime,
      iframePermissions: valuesOf(runtime.iframePermissions, GamePermissionSchema),
      sandboxFlags: valuesOf(runtime.sandboxFlags, GameSandboxFlagSchema),
      sdkCapabilities: valuesOf(runtime.sdkCapabilities, SdkCapabilitySchema),
    },
  });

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
