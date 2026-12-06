/**
 * The per-game runtime configuration (kyp/backend/game-pipeline.md section 13): the shape of
 * `game_runtime_configs` and of `GET` / `PUT /v1/admin/games/{gameId}/runtime-config`. Every list is an
 * allowlist; the fixed base sandbox tokens and browser features (kyp/frontend/game-player.md sections 5
 * and 6) are not stored, only the extras an admin turns on.
 */
import { z } from 'zod';

import { HostNameSchema } from '../common/formats.js';
import { GameOrientationSchema } from './game-enums.js';

/**
 * Browser features an admin may turn on for one game. Each maps to `allow` attribute features and
 * `Permissions-Policy` entries in kyp/frontend/game-player.md section 6. Everything else stays off.
 */
export const GAME_PERMISSIONS = [
  'MOTION_SENSORS',
  'MICROPHONE',
  'CAMERA',
  'CLIPBOARD_WRITE',
] as const;
export const GamePermissionSchema = z.enum(GAME_PERMISSIONS);

/**
 * The browser features each game permission turns on: in the iframe's `allow` attribute (the player) and in
 * the game's `Permissions-Policy` header (the API). Both must allow a feature for it to work.
 */
export const GAME_PERMISSION_FEATURES: Readonly<Record<GamePermission, readonly string[]>> = {
  MOTION_SENSORS: ['accelerometer', 'gyroscope'],
  MICROPHONE: ['microphone'],
  CAMERA: ['camera'],
  CLIPBOARD_WRITE: ['clipboard-write'],
};

/** Features every game gets; `fullscreen` is added only when the game allows fullscreen. */
export const GAME_BASE_FEATURES = ['gamepad', 'autoplay'] as const;

/**
 * Sandbox tokens an admin may add. `allow-scripts`, `allow-same-origin` and `allow-pointer-lock` are always
 * given; `allow-orientation-lock` follows the orientation. `allow-top-navigation` (and variants),
 * `allow-popups-to-escape-sandbox`, `allow-modals` and `allow-downloads` are never allowed.
 */
export const GAME_EXTRA_SANDBOX_FLAGS = ['allow-popups', 'allow-forms'] as const;
export const GameSandboxFlagSchema = z.enum(GAME_EXTRA_SANDBOX_FLAGS);

/** SDK features a game may use (game-pipeline.md section 13). */
export const SDK_CAPABILITIES = [
  'ADS_INTERSTITIAL',
  'ADS_REWARDED',
  'PROGRESS',
  'LIFECYCLE',
] as const;
export const SdkCapabilitySchema = z.enum(SDK_CAPABILITIES);

export const LOADING_TIMEOUT_SECONDS = { min: 5, max: 600, default: 60 } as const;
const MAX_ALLOWLIST_HOSTS = 20;
const MAX_RUNTIME_PARAMETERS = 20;

/** `16:9`, `4:3`, `9:16`: two whole numbers from 1 to 99. */
export const AspectRatioSchema = z
  .string()
  .regex(/^[1-9][0-9]?:[1-9][0-9]?$/, 'Use width:height, for example 16:9.');

/** A list without repeats, so the stored arrays stay clean. */
function uniqueList<Item extends z.ZodType>(item: Item, max: number) {
  return z
    .array(item)
    .max(max)
    .refine((values) => new Set(values).size === values.length, 'Each value may appear once.');
}

const HostListSchema = uniqueList(HostNameSchema, MAX_ALLOWLIST_HOSTS);

/**
 * Structured extra headers (`extra_headers`): only extra Content-Security-Policy sources, never free-text
 * header names or values. Cross-origin isolation is its own switch.
 */
export const GameExtraHeadersSchema = z.strictObject({
  imageSources: HostListSchema.default([]),
  mediaSources: HostListSchema.default([]),
  fontSources: HostListSchema.default([]),
});

/** Key/value pairs added to the entry URL's query string (`runtime_parameters`). */
export const RuntimeParametersSchema = z
  .record(
    z.string().regex(/^[A-Za-z0-9_.-]{1,40}$/, 'Use letters, digits, ".", "_" or "-", at most 40.'),
    z.string().max(200, 'Use at most 200 characters.'),
  )
  .refine(
    (parameters) => Object.keys(parameters).length <= MAX_RUNTIME_PARAMETERS,
    `Use at most ${MAX_RUNTIME_PARAMETERS} parameters.`,
  );

const runtimeConfigFields = {
  aspectRatio: AspectRatioSchema,
  orientation: GameOrientationSchema,
  isFullscreenAllowed: z.boolean(),
  isDesktopOnly: z.boolean(),
  loadingTimeoutSeconds: z
    .number()
    .int()
    .min(LOADING_TIMEOUT_SECONDS.min)
    .max(LOADING_TIMEOUT_SECONDS.max),
  iframePermissions: uniqueList(GamePermissionSchema, GAME_PERMISSIONS.length),
  sandboxFlags: uniqueList(GameSandboxFlagSchema, GAME_EXTRA_SANDBOX_FLAGS.length),
  isCrossOriginIsolated: z.boolean(),
  /** Hosts the game may contact; they become CSP `connect-src`. */
  networkAllowlist: HostListSchema,
  extraHeaders: GameExtraHeadersSchema,
  runtimeParameters: RuntimeParametersSchema,
  sdkCapabilities: uniqueList(SdkCapabilitySchema, SDK_CAPABILITIES.length),
  /** A memory hint in MB, suggested from the build; shown as a warning for phones. */
  minMemoryMb: z.number().int().min(1).max(16_384).nullable(),
};

export const RuntimeConfigSchema = z.object({
  ...runtimeConfigFields,
  /** Empty while the game still uses the defaults (no row yet). */
  updatedAt: z.iso.datetime().nullable(),
});

/** The values a game has before anyone changes them (the column defaults). */
export const DEFAULT_RUNTIME_CONFIG = {
  aspectRatio: '16:9',
  orientation: 'ANY',
  isFullscreenAllowed: true,
  isDesktopOnly: false,
  loadingTimeoutSeconds: LOADING_TIMEOUT_SECONDS.default,
  iframePermissions: [],
  sandboxFlags: [],
  isCrossOriginIsolated: false,
  networkAllowlist: [],
  extraHeaders: { imageSources: [], mediaSources: [], fontSources: [] },
  runtimeParameters: {},
  sdkCapabilities: [],
  minMemoryMb: null,
} as const satisfies Omit<z.input<typeof RuntimeConfigSchema>, 'updatedAt'>;

/**
 * `PUT …/runtime-config` replaces the whole configuration. `updatedAt` is what the form loaded (`null` when
 * it showed the defaults); a mismatch is `409 STALE_UPDATE`.
 */
export const PutRuntimeConfigBodySchema = z.strictObject({
  ...runtimeConfigFields,
  updatedAt: z.iso.datetime().nullable(),
});

export type GamePermission = z.infer<typeof GamePermissionSchema>;
export type GameSandboxFlag = z.infer<typeof GameSandboxFlagSchema>;
export type SdkCapability = z.infer<typeof SdkCapabilitySchema>;
export type GameExtraHeaders = z.infer<typeof GameExtraHeadersSchema>;
export type RuntimeConfig = z.infer<typeof RuntimeConfigSchema>;
export type PutRuntimeConfigBody = z.infer<typeof PutRuntimeConfigBodySchema>;
