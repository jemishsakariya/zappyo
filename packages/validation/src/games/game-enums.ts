/**
 * The game enums (kyp/glossary.md, kyp/backend/database-design.md section 4). They equal the database
 * enums; a test in @zappyo/database compares them with the generated Prisma enums.
 */
import { z } from 'zod';

export const INTEGRATION_METHODS = [
  'ZIP_UPLOAD',
  'FOLDER_UPLOAD',
  'EXTERNAL_URL',
  'CUSTOM',
] as const;
export const IntegrationMethodSchema = z.enum(INTEGRATION_METHODS);

export const GAME_TYPES = [
  'UNITY_WEBGL',
  'HTML5',
  'PHASER',
  'GODOT',
  'CONSTRUCT',
  'PLAYCANVAS',
  'THREEJS',
  'EXTERNAL_IFRAME',
  'CUSTOM',
] as const;
export const GameTypeSchema = z.enum(GAME_TYPES);

export const EXTERNAL_CHECK_STATUSES = ['VALID', 'INVALID', 'UNREACHABLE'] as const;
export const ExternalCheckStatusSchema = z.enum(EXTERNAL_CHECK_STATUSES);

export const AGE_CLASSIFICATIONS = ['ALL_AGES', 'CHILD_DIRECTED', 'TEEN', 'MATURE'] as const;
export const AgeClassificationSchema = z.enum(AGE_CLASSIFICATIONS);

export const GAME_ORIENTATIONS = ['ANY', 'LANDSCAPE', 'PORTRAIT'] as const;
export const GameOrientationSchema = z.enum(GAME_ORIENTATIONS);

/** kyp/frontend/game-player.md section 2. Stored in `games.supported_devices`. */
export const SUPPORTED_DEVICES = ['DESKTOP', 'TABLET', 'PHONE'] as const;
export const SupportedDeviceSchema = z.enum(SUPPORTED_DEVICES);

/**
 * A game's permanent host-name key (decision 0013): the database check `games_game_key_format_check`. The
 * player builds `{gameKey}.<GAME_DOMAIN>` from it, so it must be a safe DNS label.
 */
export const GAME_KEY_PATTERN = /^[a-z0-9]{4,32}$/;

export const GAME_MEDIA_ROLES = [
  'ICON',
  'THUMBNAIL',
  'FEATURED',
  'BANNER',
  'SCREENSHOT',
  'PREVIEW_VIDEO',
  'SOCIAL',
] as const;
export const GameMediaRoleSchema = z.enum(GAME_MEDIA_ROLES);
/** Every role but these holds at most one asset per game (a partial unique index). */
export const MULTI_ASSET_GAME_MEDIA_ROLES = ['SCREENSHOT'] as const;

export type IntegrationMethod = z.infer<typeof IntegrationMethodSchema>;
export type GameType = z.infer<typeof GameTypeSchema>;
export type ExternalCheckStatus = z.infer<typeof ExternalCheckStatusSchema>;
export type AgeClassification = z.infer<typeof AgeClassificationSchema>;
export type GameOrientation = z.infer<typeof GameOrientationSchema>;
export type SupportedDevice = z.infer<typeof SupportedDeviceSchema>;
export type GameMediaRole = z.infer<typeof GameMediaRoleSchema>;
