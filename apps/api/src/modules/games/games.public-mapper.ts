/**
 * Turns published game rows into the public game resources (`PublicGameSchema` and
 * `PublicGameSummarySchema`, decisions BE-0011 and BE-0013). Only this file decides what the public sees of
 * a game; games.public-mapper.test.ts checks that no internal field gets through.
 */
import type { PublicUrls } from '@zappyo/storage';
import {
  commonGamePlay,
  GameControlsSchema,
  GamePermissionSchema,
  GameSandboxFlagSchema,
  RuntimeParametersSchema,
  SdkCapabilitySchema,
  SupportedDeviceSchema,
  ratingSummaryOf,
  type GameBadge,
  type GamePlay,
  type PublicCategoryRef,
  type PublicGame,
  type PublicGameSummary,
  type PublicScreenshot,
  type RuntimeConfig,
  type SupportedDevice,
} from '@zappyo/validation';
import type { z } from 'zod';

import { mainUrlOf, variantsOf } from '../../common/media/media-urls.js';
import type { PublicGameRow, PublicGameSummaryRow } from './games.public-repository.js';

type Urls = Pick<PublicUrls, 'media'>;

/** A game published this many days ago or less has the NEW badge (decision BE-0013). */
export const NEW_BADGE_DAYS = 14;
const DAY_MS = 86_400_000;

interface MediaItem {
  role: string;
  mediaAsset: { variants: unknown; altText?: string };
}

interface CategoryColumns {
  slug: string;
  name: string;
  colorHue: number | null;
  isVisible: boolean;
  deletedAt: Date | null;
}

/** The values of a stored list that match the schema; anything else is left out. */
function valuesOf<Value>(values: readonly string[], schema: z.ZodType<Value>): Value[] {
  return values.flatMap((value) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}

function imageUrlOf(media: readonly MediaItem[], role: string, publicUrls: Urls): string | null {
  const item = media.find((candidate) => candidate.role === role);
  return item === undefined ? null : mainUrlOf(variantsOf(item.mediaAsset, publicUrls));
}

/** The image a game is shared with: its social image, else its featured image, else its thumbnail. */
export function shareImageUrlOf(
  row: Pick<PublicGameRow, 'media'>,
  publicUrls: Urls,
): string | null {
  return (
    imageUrlOf(row.media, 'SOCIAL', publicUrls) ??
    imageUrlOf(row.media, 'FEATURED', publicUrls) ??
    imageUrlOf(row.media, 'THUMBNAIL', publicUrls)
  );
}

/** A screenshot's widest WebP image, or `null` before it is processed. */
function screenshotOf(item: MediaItem, publicUrls: Urls): PublicScreenshot | null {
  const variants = variantsOf(item.mediaAsset, publicUrls);
  const url = mainUrlOf(variants);
  const main = variants.find((variant) => variant.url === url);
  return url === null || main === undefined
    ? null
    : { url, width: main.width, height: main.height, altText: item.mediaAsset.altText ?? '' };
}

/** A category a visitor may see, or `null` for a hidden or deleted one. */
function categoryRefOf(category: CategoryColumns | null): PublicCategoryRef | null {
  return category === null || !category.isVisible || category.deletedAt !== null
    ? null
    : { slug: category.slug, name: category.name, colorHue: category.colorHue };
}

/** The facts a badge is decided from: the publication date and the two badges `compute-trending` stored. */
export interface BadgeFacts {
  publishedAt: Date;
  hasHotBadge: boolean;
  hasTopBadge: boolean;
}

/**
 * The one badge a card shows (decision BE-0013, P7-BE-06), by precedence: `HOT` (among the most trending
 * games), then `NEW` (published in the last 14 days), then `TOP` (among the most popular games).
 */
export function badgeOf(game: BadgeFacts, now: Date): GameBadge | null {
  if (game.hasHotBadge) {
    return 'HOT';
  }
  if (now.getTime() - game.publishedAt.getTime() <= NEW_BADGE_DAYS * DAY_MS) {
    return 'NEW';
  }
  return game.hasTopBadge ? 'TOP' : null;
}

/** The devices a game runs on: a desktop-only game on a desktop alone (as `commonGamePlay` decides). */
function devicesOf(supportedDevices: readonly string[], isDesktopOnly: boolean): SupportedDevice[] {
  const devices = valuesOf(supportedDevices, SupportedDeviceSchema);
  return isDesktopOnly ? devices.filter((device) => device === 'DESKTOP') : devices;
}

/**
 * What a tile or card shows of a public game.
 *
 * @param ratingMinimumVotes Below this many votes the rating is `null` (settings group `player`, BE-0022).
 */
export function toPublicGameSummary(
  row: PublicGameSummaryRow,
  publicUrls: Urls,
  now: Date,
  ratingMinimumVotes: number,
): PublicGameSummary | null {
  if (row.publishedAt === null) {
    return null;
  }
  return {
    slug: row.slug,
    title: row.title,
    shortDescription: row.shortDescription,
    iconUrl: imageUrlOf(row.media, 'ICON', publicUrls),
    thumbnailUrl: imageUrlOf(row.media, 'THUMBNAIL', publicUrls),
    primaryCategory: categoryRefOf(row.primaryCategory),
    badge: badgeOf({ ...row, publishedAt: row.publishedAt }, now),
    playsCount: Number(row.playsCount),
    rating: ratingSummaryOf(Number(row.likesCount), Number(row.dislikesCount), ratingMinimumVotes),
    supportedDevices: devicesOf(row.supportedDevices, row.runtimeConfig?.isDesktopOnly ?? false),
    publishedAt: row.publishedAt.toISOString(),
  };
}

/**
 * How to play the game, or `null` when it has nothing to play (no ready build with files, no URL).
 *
 * @param runtimeDefaults Used while the game has no runtime configuration of its own: the site's player
 *   defaults (settings group `games`, P7-BE-10).
 */
export function toGamePlay(row: PublicGameRow, runtimeDefaults: RuntimeConfig): GamePlay | null {
  const runtime = row.runtimeConfig ?? runtimeDefaults;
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

/**
 * The public game page, or `null` when it has nothing to play. Its `seo` block is `null` here: the service
 * adds it (it needs the SEO settings and the game's override).
 */
export function toPublicGame(
  row: PublicGameRow,
  publicUrls: Urls,
  now: Date,
  ratingMinimumVotes: number,
  runtimeDefaults: RuntimeConfig,
): PublicGame | null {
  const play = toGamePlay(row, runtimeDefaults);
  if (play === null || row.publishedAt === null) {
    return null;
  }
  const primaryCategory = categoryRefOf(row.primaryCategory);
  const otherCategories = row.categories.flatMap(({ category }) => {
    const ref = categoryRefOf(category);
    return ref === null || ref.slug === primaryCategory?.slug ? [] : [ref];
  });
  const controls = GameControlsSchema.safeParse(row.controls);
  return {
    // Public since Phase 7: the website's analytics events name the game by id (decision 0030).
    id: row.id,
    slug: row.slug,
    title: row.title,
    shortDescription: row.shortDescription,
    iconUrl: imageUrlOf(row.media, 'ICON', publicUrls),
    artworkUrl: imageUrlOf(row.media, 'THUMBNAIL', publicUrls),
    primaryCategory,
    categories: primaryCategory === null ? otherCategories : [primaryCategory, ...otherCategories],
    tags: row.tags.map(({ tag }) => ({ slug: tag.slug, name: tag.name })),
    longDescriptionHtml: row.longDescriptionHtml,
    howToPlayHtml: row.howToPlayHtml,
    featuresHtml: row.featuresHtml,
    tipsHtml: row.tipsHtml,
    additionalContentHtml: row.additionalContentHtml,
    controls: controls.success ? controls.data : [],
    screenshots: row.media.flatMap((item) => {
      const screenshot = item.role === 'SCREENSHOT' ? screenshotOf(item, publicUrls) : null;
      return screenshot === null ? [] : [screenshot];
    }),
    developerName: row.developerName,
    developerWebsite: row.developerWebsite,
    publisher: row.publisher,
    language: row.language,
    ageClassification: row.ageClassification,
    releasedAt: row.releasedAt === null ? null : row.releasedAt.toISOString().slice(0, 10),
    publishedAt: row.publishedAt.toISOString(),
    contentUpdatedAt: row.contentUpdatedAt === null ? null : row.contentUpdatedAt.toISOString(),
    badge: badgeOf({ ...row, publishedAt: row.publishedAt }, now),
    playsCount: Number(row.playsCount),
    rating: ratingSummaryOf(Number(row.likesCount), Number(row.dislikesCount), ratingMinimumVotes),
    play,
    seo: null,
    faqs: [],
    isAdsEnabled: row.isAdsEnabled,
  };
}
