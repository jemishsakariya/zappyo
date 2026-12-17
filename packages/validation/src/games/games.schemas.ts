/**
 * Contracts of the admin game routes, `/v1/admin/games…` (kyp/backend/api-design.md, games). The public
 * game resource is in `public-game.schemas.ts`.
 */
import { z } from 'zod';

import { ERROR_CODES } from '../common/error-codes.js';
import { CalendarDateSchema, HttpsUrlSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugSchema } from '../common/slug.js';
import { sortValues } from '../common/sort.js';
import {
  BUILD_STATUSES,
  BuildStatusSchema,
  GAME_STATUSES,
  GameStatusSchema,
} from '../common/statuses.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import { MediaAssetSummarySchema } from '../media/media.schemas.js';
import {
  AgeClassificationSchema,
  ExternalCheckStatusSchema,
  GameMediaRoleSchema,
  GameTypeSchema,
  IntegrationMethodSchema,
  MULTI_ASSET_GAME_MEDIA_ROLES,
  SupportedDeviceSchema,
} from './game-enums.js';

/** Categories one game may have; the bulk "set category" action keeps to it too. */
export const MAX_CATEGORIES_PER_GAME = 10;
export const MAX_TAGS_PER_GAME = 30;
const MAX_CONTROLS = 30;
export const MAX_SCREENSHOTS_PER_GAME = 20;
/** Bulk actions and manual ordering take at most this many games at once. */
export const MAX_GAMES_PER_BULK_REQUEST = 100;
export const MAX_GAMES_PER_ORDER_REQUEST = 500;

// ── Field rules ───────────────────────────────────────────────────────────────────────────────────────

const GameTitleSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(120, 'Use at most 120 characters.');
const ShortDescriptionSchema = z.string().trim().max(300, 'Use at most 300 characters.');
/** Rich text, cleaned by the server's sanitiser (P2-BE-08) before it is stored. */
const GameHtmlSchema = z.string().max(50_000, 'Use at most 50,000 characters.');
const PlainNameSchema = z.string().trim().max(120, 'Use at most 120 characters.');
/** A BCP 47 language tag: `en`, `pt-BR`, `zh-Hant`. */
const LanguageSchema = z
  .string()
  .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, 'Use a language code such as en or pt-BR.');
const LicenseInfoSchema = z.string().trim().max(2_000, 'Use at most 2,000 characters.');

/** One line of the controls list: a key (or gesture) and what it does. */
export const GameControlSchema = z.strictObject({
  key: z.string().trim().min(1, 'Must not be empty.').max(40, 'Use at most 40 characters.'),
  action: z.string().trim().min(1, 'Must not be empty.').max(120, 'Use at most 120 characters.'),
});
export const GameControlsSchema = z.array(GameControlSchema).max(MAX_CONTROLS);

function uniqueIds(max: number) {
  return z
    .array(IdSchema)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length, 'Each id may appear once.');
}

// ── Responses ─────────────────────────────────────────────────────────────────────────────────────────

export const CatalogueRefSchema = z.object({ id: IdSchema, slug: z.string(), name: z.string() });

/** The game's active build, in short. */
export const ActiveBuildRefSchema = z.object({
  id: IdSchema,
  versionNumber: z.number().int().min(1),
  entryPoint: z.string().nullable(),
  /** What the engine detectors found in this build; the game's `gameType` is it unless overridden. */
  detectedGameType: GameTypeSchema.nullable(),
  activatedAt: z.iso.datetime().nullable(),
});

export const GameMediaItemSchema = z.object({
  role: GameMediaRoleSchema,
  sortOrder: z.number().int(),
  asset: MediaAssetSummarySchema,
});

/** `GET /v1/admin/games/{gameId}`: everything the edit form shows. */
export const AdminGameSchema = z.object({
  id: IdSchema,
  /** The permanent host-name key (decision 0013). */
  gameKey: z.string(),
  slug: z.string(),
  title: z.string(),
  shortDescription: z.string(),
  longDescriptionHtml: z.string(),
  howToPlayHtml: z.string(),
  featuresHtml: z.string(),
  tipsHtml: z.string(),
  additionalContentHtml: z.string(),
  controls: GameControlsSchema,
  status: GameStatusSchema,
  integrationMethod: IntegrationMethodSchema,
  gameType: GameTypeSchema.nullable(),
  activeBuild: ActiveBuildRefSchema.nullable(),
  externalUrl: z.string().nullable(),
  externalCheckStatus: ExternalCheckStatusSchema.nullable(),
  externalCheckReason: z.string().nullable(),
  externalCheckedAt: z.iso.datetime().nullable(),
  /** Daily checks failed in a row; from `EXTERNAL_CHECK_ALERT_AFTER` on the game is flagged (P6-BE-15). */
  externalCheckFailures: z.number().int().min(0),
  primaryCategoryId: IdSchema.nullable(),
  categories: z.array(CatalogueRefSchema),
  tags: z.array(CatalogueRefSchema),
  media: z.array(GameMediaItemSchema),
  developerName: z.string(),
  developerWebsite: z.string().nullable(),
  /** The developer submission this game was made from (P6-AD-05), or `null`. */
  sourceSubmissionId: IdSchema.nullable(),
  publisher: z.string(),
  language: z.string(),
  ageClassification: AgeClassificationSchema,
  licenseInfo: z.string(),
  isLicenseConfirmed: z.boolean(),
  isFeatured: z.boolean(),
  isAdsEnabled: z.boolean(),
  isDisabled: z.boolean(),
  supportedDevices: z.array(SupportedDeviceSchema),
  sortOrder: z.number().int(),
  releasedAt: CalendarDateSchema.nullable(),
  publishedAt: z.iso.datetime().nullable(),
  scheduledPublishAt: z.iso.datetime().nullable(),
  contentUpdatedAt: z.iso.datetime().nullable(),
  playsCount: z.number().int().min(0),
  likesCount: z.number().int().min(0),
  dislikesCount: z.number().int().min(0),
  favoritesCount: z.number().int().min(0),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});

/** One row of the admin game table. */
export const AdminGameListItemSchema = z.object({
  id: IdSchema,
  gameKey: z.string(),
  slug: z.string(),
  title: z.string(),
  status: GameStatusSchema,
  integrationMethod: IntegrationMethodSchema,
  gameType: GameTypeSchema.nullable(),
  primaryCategory: CatalogueRefSchema.nullable(),
  iconUrl: z.url().nullable(),
  activeBuildVersion: z.number().int().nullable(),
  /** The status of the newest build, so the table can show processing and failures. */
  latestBuildStatus: BuildStatusSchema.nullable(),
  developerName: z.string(),
  isFeatured: z.boolean(),
  isDisabled: z.boolean(),
  /** Daily external URL checks failed in a row (`0` for other games). */
  externalCheckFailures: z.number().int().min(0),
  sortOrder: z.number().int(),
  playsCount: z.number().int().min(0),
  publishedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
});

// ── List ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Daily external URL checks failed in a row before a game is flagged in the admin table and staff get the
 * "published external game is failing" email (game-pipeline.md section 12, P6-BE-15).
 */
export const EXTERNAL_CHECK_ALERT_AFTER = 3;

export const GAME_SORT_FIELDS = [
  'title',
  'createdAt',
  'updatedAt',
  'publishedAt',
  'playsCount',
  'sortOrder',
] as const;

export const ListGamesQuerySchema = PaginationQuerySchema.extend({
  /** Part of the title, slug or game key. */
  q: z.string().trim().min(1).max(100).optional(),
  status: z.enum(GAME_STATUSES).optional(),
  gameType: GameTypeSchema.optional(),
  categoryId: IdSchema.optional(),
  /** Part of the developer name (developer accounts arrive in Phase 6). */
  developer: z.string().trim().min(1).max(100).optional(),
  /** Games whose newest build has this status. */
  buildStatus: z.enum(BUILD_STATUSES).optional(),
  /** `true`: featured games only. `false`: the others (P3-BE-17). */
  featured: z.enum(['true', 'false']).optional(),
  /**
   * `true`: games whose external URL failed its daily check `EXTERNAL_CHECK_ALERT_AFTER` days in a row or
   * more. `false`: the others (P6-BE-15).
   */
  externalCheckFailing: z.enum(['true', 'false']).optional(),
  /** `exclude` (default): games not in the bin. `only`: the bin. */
  deleted: z.enum(['exclude', 'only']).default('exclude'),
  sort: z.enum(sortValues(GAME_SORT_FIELDS)).default('-updatedAt'),
});

export const GameParamsSchema = z.object({ gameId: IdSchema });

// ── Create and edit ───────────────────────────────────────────────────────────────────────────────────

/** `POST /v1/admin/games`: a draft with a new permanent `gameKey`; the slug is made from the title. */
export const CreateGameBodySchema = z.strictObject({
  title: GameTitleSchema,
  slug: SlugSchema.optional(),
  integrationMethod: IntegrationMethodSchema,
});

/**
 * `PATCH /v1/admin/games/{gameId}`: the Basic and Content tabs. Status, builds, the external URL, media,
 * runtime config and the disable switch have their own routes. `primaryCategoryId` must be one of
 * `categoryIds` (checked in the service when either changes).
 */
export const UpdateGameBodySchema = z
  .strictObject({
    title: GameTitleSchema.optional(),
    slug: SlugSchema.optional(),
    shortDescription: ShortDescriptionSchema.optional(),
    longDescriptionHtml: GameHtmlSchema.optional(),
    howToPlayHtml: GameHtmlSchema.optional(),
    featuresHtml: GameHtmlSchema.optional(),
    tipsHtml: GameHtmlSchema.optional(),
    additionalContentHtml: GameHtmlSchema.optional(),
    controls: GameControlsSchema.optional(),
    integrationMethod: IntegrationMethodSchema.optional(),
    /**
     * The engine as the admin sets it. With an active build it is that build's override too (`null`: the
     * detected engine), so activating the build again keeps it.
     */
    gameType: GameTypeSchema.nullable().optional(),
    categoryIds: uniqueIds(MAX_CATEGORIES_PER_GAME).optional(),
    primaryCategoryId: IdSchema.nullable().optional(),
    tagIds: uniqueIds(MAX_TAGS_PER_GAME).optional(),
    developerName: PlainNameSchema.optional(),
    developerWebsite: HttpsUrlSchema.nullable().optional(),
    publisher: PlainNameSchema.optional(),
    language: LanguageSchema.optional(),
    ageClassification: AgeClassificationSchema.optional(),
    licenseInfo: LicenseInfoSchema.optional(),
    isLicenseConfirmed: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    isAdsEnabled: z.boolean().optional(),
    supportedDevices: z
      .array(SupportedDeviceSchema)
      .refine((devices) => new Set(devices).size === devices.length, 'Each device may appear once.')
      .optional(),
    releasedAt: CalendarDateSchema.nullable().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/**
 * `PUT /v1/admin/games/{gameId}/media`: every media role of the game at once. Each single-asset role
 * appears at most once; screenshots are ordered by their position. It is a game edit, so it sends the
 * game's `updatedAt` it loaded (`409 STALE_UPDATE` when the game changed since) and answers the game.
 */
export const PutGameMediaBodySchema = z.strictObject({
  updatedAt: LoadedUpdatedAtSchema,
  items: z
    .array(z.strictObject({ role: GameMediaRoleSchema, mediaAssetId: IdSchema }))
    .max(MAX_SCREENSHOTS_PER_GAME + GameMediaRoleSchema.options.length)
    .refine((items) => {
      const singles = items
        .filter((item) => !MULTI_ASSET_GAME_MEDIA_ROLES.some((role) => role === item.role))
        .map((item) => item.role);
      return new Set(singles).size === singles.length;
    }, 'Each media role but SCREENSHOT may appear once.')
    .refine(
      (items) =>
        items.filter((item) => item.role === 'SCREENSHOT').length <= MAX_SCREENSHOTS_PER_GAME,
      `Use at most ${MAX_SCREENSHOTS_PER_GAME} screenshots.`,
    ),
});

export const GameMediaListSchema = z.object({ data: z.array(GameMediaItemSchema) });

/**
 * Why an external URL failed its check, one code per line of the admin's checklist
 * (kyp/backend/game-pipeline.md section 12). `UNREACHABLE` and a server error leave the status
 * `UNREACHABLE`; every other code makes it `INVALID`.
 */
export const EXTERNAL_CHECK_FAILURES = [
  'NOT_HTTPS',
  'DOMAIN_NOT_ALLOWED',
  'PRIVATE_ADDRESS',
  'UNREACHABLE',
  'TOO_MANY_REDIRECTS',
  'BAD_STATUS',
  'NOT_HTML',
  'EMBEDDING_REFUSED',
] as const;
export const ExternalCheckFailureSchema = z.enum(EXTERNAL_CHECK_FAILURES);

/**
 * `PUT /v1/admin/games/{gameId}/external-source`: Method C. The check runs straight away. It is a game
 * edit, so it sends the game's `updatedAt` it loaded (`409 STALE_UPDATE` when the game changed since).
 */
export const PutExternalSourceBodySchema = z.strictObject({
  externalUrl: HttpsUrlSchema,
  updatedAt: LoadedUpdatedAtSchema,
});

export const ExternalSourceSchema = z.object({
  externalUrl: z.string().nullable(),
  /** Empty until the first check has finished. */
  externalCheckStatus: ExternalCheckStatusSchema.nullable(),
  externalCheckReason: z.string().nullable(),
  externalCheckedAt: z.iso.datetime().nullable(),
  /** Which check failed in this answer; `null` when the URL passed. Not stored. */
  failure: ExternalCheckFailureSchema.nullable(),
  /** The game's new version: the next edit sends it. */
  updatedAt: z.iso.datetime(),
});

/**
 * The worker's daily recheck of external games (decision BE-0010): the fan-out asks the API to queue one
 * `check-external-url` job per published external game, and each job asks the API to check one game.
 */
export const INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH = '/internal/external-url-checks';
export function internalExternalCheckPath(gameId: string): string {
  return `${INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH}/${encodeURIComponent(gameId)}`;
}
export const QueuedExternalChecksSchema = z.object({ queued: z.number().int().min(0) });
export const ExternalRecheckResultSchema = z.object({
  /** The status now saved; `null` when the game was not checked (not external, no URL, in the bin). */
  externalCheckStatus: ExternalCheckStatusSchema.nullable(),
});

// ── Publication ───────────────────────────────────────────────────────────────────────────────────────

/** The keys of game-pipeline.md section 11 "Publish requirements", in checklist order. */
export const PUBLISH_REQUIREMENT_KEYS = [
  'title',
  'slug',
  'shortDescription',
  'longDescription',
  'primaryCategory',
  'licenseInfo',
  'licenseConfirmed',
  'icon',
  'thumbnail',
  'activeBuild',
  'supportedDevices',
  'orientation',
] as const;
export const PublishRequirementKeySchema = z.enum(PUBLISH_REQUIREMENT_KEYS);

/** `GET …/publish-check`, and `details` of `422 GAME_NOT_READY`. */
export const PublishCheckSchema = z.object({
  isReady: z.boolean(),
  missing: z.array(PublishRequirementKeySchema),
});

/** `POST …/schedule`: the service refuses a time in the past. */
export const ScheduleGameBodySchema = z.strictObject({ publishAt: z.iso.datetime() });

/** `POST …/disable` and `POST …/enable`: the reason goes to the audit log. */
export const DisableGameBodySchema = z.strictObject({
  reason: z.string().trim().min(1, 'Say why.').max(500, 'Use at most 500 characters.'),
});
export const EnableGameBodySchema = DisableGameBodySchema;

/**
 * `POST /internal/publish-scheduled`: the worker's `publish-scheduled-content` job asks the API to publish
 * the games whose time has come (decision BE-0010). Not public API.
 */
export const INTERNAL_PUBLISH_SCHEDULED_PATH = '/internal/publish-scheduled';
export const ScheduledPublishResultSchema = z.object({
  /** Games now published. */
  published: z.array(IdSchema),
  /** Games no longer ready, or disabled: back to `DRAFT`. */
  skipped: z.array(IdSchema),
});

/** How long a game stays in the bin before `purge-soft-deleted` deletes it forever (P7-BE-12, BE-0031). */
export const GAME_BIN_RETENTION_DAYS = 30;

/**
 * `POST /internal/purge-binned-games`: the worker's `purge-soft-deleted` job asks the API to delete forever
 * the games in the bin for longer than `GAME_BIN_RETENTION_DAYS` (decision BE-0012). Not public API.
 */
export const INTERNAL_PURGE_BINNED_GAMES_PATH = '/internal/purge-binned-games';
export const PurgedBinnedGamesSchema = z.object({
  /** Games deleted forever by this run. */
  deleted: z.array(IdSchema),
  /** Games past the retention kept for now: a build or upload still running, or the queue was down. */
  skipped: z.array(IdSchema),
});

export const BULK_GAME_ACTIONS = [
  'PUBLISH',
  'UNPUBLISH',
  'ARCHIVE',
  'DELETE',
  'SET_CATEGORY',
] as const;

const BulkGameIdsSchema = uniqueIds(MAX_GAMES_PER_BULK_REQUEST).min(1);

/** `POST /v1/admin/games/bulk`: each game is handled on its own, with its own permission and rules. */
export const BulkGamesBodySchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('PUBLISH'), gameIds: BulkGameIdsSchema }),
  z.strictObject({ action: z.literal('UNPUBLISH'), gameIds: BulkGameIdsSchema }),
  z.strictObject({ action: z.literal('ARCHIVE'), gameIds: BulkGameIdsSchema }),
  z.strictObject({ action: z.literal('DELETE'), gameIds: BulkGameIdsSchema }),
  z.strictObject({
    action: z.literal('SET_CATEGORY'),
    gameIds: BulkGameIdsSchema,
    /** Becomes each game's primary category and is added to its categories. */
    categoryId: IdSchema,
  }),
]);

export const BulkGameResultSchema = z.object({
  gameId: IdSchema,
  isSuccess: z.boolean(),
  /**
   * Why this game was refused, as its one-game route would answer: code, message and details (for
   * `GAME_NOT_READY`, the missing requirements). `null` when it succeeded.
   */
  error: z
    .object({ code: z.enum(ERROR_CODES), message: z.string(), details: z.unknown().optional() })
    .nullable(),
});
export const BulkGamesResultSchema = z.object({ data: z.array(BulkGameResultSchema) });

/** `PUT /v1/admin/games/order`: games in their manual order; positions become `sort_order`. */
export const OrderGamesBodySchema = z.strictObject({
  orderedGameIds: uniqueIds(MAX_GAMES_PER_ORDER_REQUEST).min(1),
});

export type GameControl = z.infer<typeof GameControlSchema>;
export type CatalogueRef = z.infer<typeof CatalogueRefSchema>;
export type ActiveBuildRef = z.infer<typeof ActiveBuildRefSchema>;
export type GameMediaItem = z.infer<typeof GameMediaItemSchema>;
export type AdminGame = z.infer<typeof AdminGameSchema>;
export type AdminGameListItem = z.infer<typeof AdminGameListItemSchema>;
export type ListGamesQuery = z.infer<typeof ListGamesQuerySchema>;
export type CreateGameBody = z.infer<typeof CreateGameBodySchema>;
export type UpdateGameBody = z.infer<typeof UpdateGameBodySchema>;
export type PutGameMediaBody = z.infer<typeof PutGameMediaBodySchema>;
export type PutExternalSourceBody = z.infer<typeof PutExternalSourceBodySchema>;
export type ExternalSource = z.infer<typeof ExternalSourceSchema>;
export type ExternalCheckFailure = z.infer<typeof ExternalCheckFailureSchema>;
export type QueuedExternalChecks = z.infer<typeof QueuedExternalChecksSchema>;
export type ExternalRecheckResult = z.infer<typeof ExternalRecheckResultSchema>;
export type PublishRequirementKey = z.infer<typeof PublishRequirementKeySchema>;
export type PublishCheck = z.infer<typeof PublishCheckSchema>;
export type ScheduleGameBody = z.infer<typeof ScheduleGameBodySchema>;
export type DisableGameBody = z.infer<typeof DisableGameBodySchema>;
export type ScheduledPublishResult = z.infer<typeof ScheduledPublishResultSchema>;
export type PurgedBinnedGames = z.infer<typeof PurgedBinnedGamesSchema>;
export type BulkGameAction = (typeof BULK_GAME_ACTIONS)[number];
export type BulkGamesBody = z.infer<typeof BulkGamesBodySchema>;
export type BulkGameResult = z.infer<typeof BulkGameResultSchema>;
export type OrderGamesBody = z.infer<typeof OrderGamesBodySchema>;
