/**
 * The public game resource, `GET /v1/games/{slug}` (kyp/backend/api-design.md, games; decision BE-0011). In
 * Phase 2 it holds only what the minimal game page needs: the page's few texts and images, and `play`, every
 * field the player's `PlayableGame` reads (kyp/frontend/game-player.md section 2). Phase 3 (P3-BE-02) adds
 * the rest of the page. No internal field (storage keys, scan results, admin ids, notes) is ever part of it.
 */
import { z } from 'zod';

import { SlugParamsSchema } from '../common/slug.js';
import { IdSchema } from '../common/ids.js';
import {
  GAME_KEY_PATTERN,
  GameOrientationSchema,
  GameTypeSchema,
  SupportedDeviceSchema,
} from './game-enums.js';
import {
  AspectRatioSchema,
  GamePermissionSchema,
  GameSandboxFlagSchema,
  RuntimeParametersSchema,
  SdkCapabilitySchema,
} from './runtime-config.schemas.js';

/** What every playable game has, hosted or external. */
const playFields = {
  /** The game's permanent host-name key (decision 0013): its subdomain on the game domain. */
  gameKey: z.string().regex(GAME_KEY_PATTERN),
  engine: GameTypeSchema,
  aspectRatio: AspectRatioSchema,
  orientation: GameOrientationSchema,
  /** The devices it runs on; only `DESKTOP` for a desktop-only game. */
  supportedDevices: z.array(SupportedDeviceSchema),
  isFullscreenAllowed: z.boolean(),
  /** True for a desktop-only game. */
  requiresKeyboard: z.boolean(),
  /** True for the engines that cannot draw without WebGL. */
  requiresWebGL: z.boolean(),
  /** Extra browser features this game may use (game-player.md section 6). */
  permissions: z.array(GamePermissionSchema),
  /** Extra sandbox tokens this game may use. */
  sandboxFlags: z.array(GameSandboxFlagSchema),
  isCrossOriginIsolated: z.boolean(),
  /** The SDK features this game may use. */
  capabilities: z.array(SdkCapabilitySchema),
  loadingTimeoutSeconds: z.number().int().min(1),
  /** A memory hint in MB, for the warning on phones; `null` when none is known. */
  minMemoryMb: z.number().int().min(1).nullable(),
};

/** A game whose build we host on the game domain. */
export const HostedGamePlaySchema = z.object({
  ...playFields,
  integrationMethod: z.enum(['ZIP_UPLOAD', 'FOLDER_UPLOAD', 'CUSTOM']),
  /** The active build: part of the game's address, so a new build is a new address. */
  buildId: IdSchema,
  /** The start file, relative to the build folder. */
  entryPoint: z.string().min(1),
  /** Added to the entry URL's query string. */
  runtimeParameters: RuntimeParametersSchema,
});

/** A game on a trusted external site (Method C). */
export const ExternalGamePlaySchema = z.object({
  ...playFields,
  integrationMethod: z.literal('EXTERNAL_URL'),
  externalUrl: z.url({ protocol: /^https$/ }),
});

/** How to play the game: what the player needs to build the frame and run its checks. */
export const GamePlaySchema = z.discriminatedUnion('integrationMethod', [
  HostedGamePlaySchema,
  ExternalGamePlaySchema,
]);

/** `GET /v1/games/{slug}`: one published game. */
export const PublicGameSchema = z.object({
  slug: z.string(),
  title: z.string(),
  shortDescription: z.string(),
  /** The icon's image, or `null` before it is processed. */
  iconUrl: z.url().nullable(),
  /** The large image for the player's Play screen (the thumbnail), or `null`. */
  artworkUrl: z.url().nullable(),
  /** For the breadcrumb. */
  primaryCategory: z.object({ slug: z.string(), name: z.string() }).nullable(),
  play: GamePlaySchema,
});

export const PublicGameParamsSchema = SlugParamsSchema;

export type HostedGamePlay = z.infer<typeof HostedGamePlaySchema>;
export type ExternalGamePlay = z.infer<typeof ExternalGamePlaySchema>;
export type GamePlay = z.infer<typeof GamePlaySchema>;
export type PublicGame = z.infer<typeof PublicGameSchema>;
