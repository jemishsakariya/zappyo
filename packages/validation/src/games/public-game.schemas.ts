/**
 * The public game resources (kyp/backend/api-design.md, games): the game page `GET /v1/games/{slug}`
 * (decision BE-0011, grown in P3-BE-02), the lists `GET /v1/games` and `…/related`, and `…/play`, every field
 * the player's `PlayableGame` reads (kyp/frontend/game-player.md section 2). Decision BE-0013 sets the list
 * orders and the badge rule. No internal field (storage keys, scan results, admin ids, notes) is ever part of
 * them.
 */
import { z } from 'zod';

import { CalendarDateSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { SlugParamsSchema, SlugSchema } from '../common/slug.js';
import {
  AgeClassificationSchema,
  GAME_KEY_PATTERN,
  GameOrientationSchema,
  GameTypeSchema,
  SupportedDeviceSchema,
} from './game-enums.js';
import { PublicFaqGroupSchema } from '../faqs/faqs.schemas.js';
import { RatingSummarySchema } from '../player-library/ratings.schemas.js';
import { PublicSeoSchema } from '../seo/seo.schemas.js';
import { GameControlSchema } from './games.schemas.js';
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

// ── Lists ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The orders of a public game list (decision BE-0013). They are ranking rules, not columns, so they are
 * named rather than written `-field`: `popular` (the default), `new`, `trending` and `rated`.
 */
export const PUBLIC_GAME_SORTS = ['popular', 'new', 'trending', 'rated'] as const;
export const PublicGameSortSchema = z.enum(PUBLIC_GAME_SORTS);

/**
 * The one badge a game tile may show (kyp/frontend/ui-ux-design-system.md), from a real rule only, in order
 * of precedence (decision 0030 section 4): `HOT` (top games by trending score), then `NEW` (published in the
 * last 14 days), then `TOP` (top games by popularity score). The API decides it; the website only shows it.
 */
export const GAME_BADGES = ['HOT', 'NEW', 'TOP'] as const;
export const GameBadgeSchema = z.enum(GAME_BADGES);

/** `GET /v1/games`: published games, filtered and in one of the public orders. */
export const ListPublicGamesQuerySchema = PaginationQuerySchema.extend({
  /** Games in this category (any of a game's categories, not only its primary one). */
  category: SlugSchema.optional(),
  /** Games with this tag. */
  tag: SlugSchema.optional(),
  /** Games that run on this device. */
  device: SupportedDeviceSchema.optional(),
  sort: PublicGameSortSchema.default('popular'),
});

/** The most games one lookup names: a browser keeps at most this many favorites (decision FE-0005). */
export const GAMES_LOOKUP_MAX = 500;

/**
 * `POST /v1/games/lookup`: the tiles of games a browser keeps by slug (favorites, recently played). A `POST`
 * because 500 slugs do not fit in an address.
 */
export const GamesLookupBodySchema = z.strictObject({
  slugs: z.array(SlugSchema).min(1).max(GAMES_LOOKUP_MAX),
});

/** The most related games one answer gives. */
export const RELATED_GAMES_MAX = 24;
export const RELATED_GAMES_DEFAULT = 12;

/** `GET /v1/games/{slug}/related`: a short list, so a limit and no pages. */
export const RelatedGamesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(RELATED_GAMES_MAX).default(RELATED_GAMES_DEFAULT),
});

/** A category as a game shows it: for the breadcrumb, the pills and the placeholder colour. */
export const PublicCategoryRefSchema = z.object({
  slug: z.string(),
  name: z.string(),
  /** The hue (0–359) of the category's colour, or `null` for the default colour. */
  colorHue: z.number().int().min(0).max(359).nullable(),
});

export const PublicTagRefSchema = z.object({ slug: z.string(), name: z.string() });

/** What a tile or card shows of a game. */
export const PublicGameSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  shortDescription: z.string(),
  /** The icon's image, or `null` before it is processed. */
  iconUrl: z.url().nullable(),
  /** The tile and card image, or `null` (the category colour stands in). */
  thumbnailUrl: z.url().nullable(),
  primaryCategory: PublicCategoryRefSchema.nullable(),
  /** At most one badge; `null` when no rule gives one. */
  badge: GameBadgeSchema.nullable(),
  /** Counted plays; `0` until plays are counted (Phase 7), and the website shows no count then. */
  playsCount: z.number().int().min(0),
  /**
   * Likes and dislikes, or `null` below the minimum number of votes (decision BE-0022). An answer cached
   * before this field existed (the website's data cache) reads as no rating.
   */
  rating: RatingSummarySchema.nullable().default(null),
  supportedDevices: z.array(SupportedDeviceSchema),
  publishedAt: z.iso.datetime(),
});

// ── One game ──────────────────────────────────────────────────────────────────────────────────────────

/** A screenshot, ready to show: its main image and size. */
export const PublicScreenshotSchema = z.object({
  url: z.url(),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  altText: z.string(),
});

/** `GET /v1/games/{slug}`: one published game, everything its page shows. */
export const PublicGameSchema = z.object({
  /**
   * The game's id, which the website's analytics events name (`gameId`, decision 0030 section 2). An answer
   * cached before this field existed reads as `null`: the page then sends no game events.
   */
  id: IdSchema.nullable().default(null),
  slug: z.string(),
  title: z.string(),
  shortDescription: z.string(),
  /** The icon's image, or `null` before it is processed. */
  iconUrl: z.url().nullable(),
  /** The large image for the player's Play screen (the thumbnail), or `null`. */
  artworkUrl: z.url().nullable(),
  /** For the breadcrumb. */
  primaryCategory: PublicCategoryRefSchema.nullable(),
  /** Every visible category, the primary one first. */
  categories: z.array(PublicCategoryRefSchema),
  /** Every visible tag, by name. */
  tags: z.array(PublicTagRefSchema),
  /** Sanitised when saved (kyp/security.md); empty blocks are not shown. */
  longDescriptionHtml: z.string(),
  howToPlayHtml: z.string(),
  featuresHtml: z.string(),
  tipsHtml: z.string(),
  additionalContentHtml: z.string(),
  controls: z.array(GameControlSchema),
  screenshots: z.array(PublicScreenshotSchema),
  developerName: z.string(),
  developerWebsite: z.url().nullable(),
  publisher: z.string(),
  /** A BCP 47 language tag. */
  language: z.string(),
  ageClassification: AgeClassificationSchema,
  releasedAt: CalendarDateSchema.nullable(),
  publishedAt: z.iso.datetime(),
  /** When the page's content last changed, or `null`. */
  contentUpdatedAt: z.iso.datetime().nullable(),
  badge: GameBadgeSchema.nullable(),
  playsCount: z.number().int().min(0),
  /** As on a tile (decision BE-0022); the rating buttons read the live answer of `…/rating`. */
  rating: RatingSummarySchema.nullable().default(null),
  play: GamePlaySchema,
  /**
   * The page's final SEO values (P4-BE-02). An answer saved before this field existed (the website's data
   * cache) reads as `null`, and the website falls back to its own defaults.
   */
  seo: PublicSeoSchema.nullable().default(null),
  /**
   * The page's visible FAQ groups, in order, each with its visible questions (P4-BE-10). An answer saved
   * before this field existed reads as none.
   */
  faqs: z.array(PublicFaqGroupSchema).default([]),
  /**
   * Whether the game's page and the game may show ads (P5-BE-09). An answer saved before this field
   * existed reads as allowed: the ads configuration still decides.
   */
  isAdsEnabled: z.boolean().default(true),
});

export const PublicGameParamsSchema = SlugParamsSchema;

export type HostedGamePlay = z.infer<typeof HostedGamePlaySchema>;
export type ExternalGamePlay = z.infer<typeof ExternalGamePlaySchema>;
export type GamePlay = z.infer<typeof GamePlaySchema>;
export type PublicGameSort = z.infer<typeof PublicGameSortSchema>;
export type GameBadge = z.infer<typeof GameBadgeSchema>;
export type ListPublicGamesQuery = z.infer<typeof ListPublicGamesQuerySchema>;
export type RelatedGamesQuery = z.infer<typeof RelatedGamesQuerySchema>;
export type PublicCategoryRef = z.infer<typeof PublicCategoryRefSchema>;
export type PublicTagRef = z.infer<typeof PublicTagRefSchema>;
export type PublicGameSummary = z.infer<typeof PublicGameSummarySchema>;
export type PublicScreenshot = z.infer<typeof PublicScreenshotSchema>;
export type PublicGame = z.infer<typeof PublicGameSchema>;
export type GamesLookupBody = z.infer<typeof GamesLookupBodySchema>;
