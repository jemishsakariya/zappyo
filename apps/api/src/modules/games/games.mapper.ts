/** Turns game rows into the admin contracts. Media keys become URLs on the assets host here. */
import type { PublicUrls } from '@zappyo/storage';
import {
  GameControlsSchema,
  RuntimeConfigSchema,
  SupportedDeviceSchema,
  type AdminGame,
  type AdminGameListItem,
  type CatalogueRef,
  type GameControl,
  type RuntimeConfig,
  type SupportedDevice,
} from '@zappyo/validation';

import { toMediaAssetSummary } from '../../common/media/media-urls.js';
import type { GameListRow, GameRow, RuntimeConfigRow } from './games.repository.js';

type Urls = Pick<PublicUrls, 'media'>;

/** The stored controls; a value that does not match the schema shows as none. */
export function controlsOf(value: unknown): GameControl[] {
  const parsed = GameControlsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

function devicesOf(values: readonly string[]): SupportedDevice[] {
  return values.flatMap((value) => {
    const parsed = SupportedDeviceSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}

function byName(left: CatalogueRef, right: CatalogueRef): number {
  return left.name.localeCompare(right.name);
}

function isoOrNull(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

export function toAdminGame(row: GameRow, publicUrls: Urls): AdminGame {
  return {
    id: row.id,
    gameKey: row.gameKey,
    slug: row.slug,
    title: row.title,
    shortDescription: row.shortDescription,
    longDescriptionHtml: row.longDescriptionHtml,
    howToPlayHtml: row.howToPlayHtml,
    featuresHtml: row.featuresHtml,
    tipsHtml: row.tipsHtml,
    additionalContentHtml: row.additionalContentHtml,
    controls: controlsOf(row.controls),
    status: row.status,
    integrationMethod: row.integrationMethod,
    gameType: row.gameType,
    activeBuild:
      row.activeBuild === null
        ? null
        : {
            id: row.activeBuild.id,
            versionNumber: row.activeBuild.versionNumber,
            entryPoint: row.activeBuild.entryPoint,
            detectedGameType: row.activeBuild.detectedGameType,
            activatedAt: isoOrNull(row.activeBuild.activatedAt),
          },
    externalUrl: row.externalUrl,
    externalCheckStatus: row.externalCheckStatus,
    externalCheckReason: row.externalCheckReason,
    externalCheckedAt: isoOrNull(row.externalCheckedAt),
    externalCheckFailures: row.externalCheckFailures,
    primaryCategoryId: row.primaryCategoryId,
    categories: row.categories.map((link) => link.category).sort(byName),
    tags: row.tags.map((link) => link.tag).sort(byName),
    media: row.media.map((item) => ({
      role: item.role,
      sortOrder: item.sortOrder,
      asset: toMediaAssetSummary(item.mediaAsset, publicUrls),
    })),
    developerName: row.developerName,
    developerWebsite: row.developerWebsite,
    sourceSubmissionId: row.sourceSubmissionId,
    publisher: row.publisher,
    language: row.language,
    ageClassification: row.ageClassification,
    licenseInfo: row.licenseInfo,
    isLicenseConfirmed: row.isLicenseConfirmed,
    isFeatured: row.isFeatured,
    isAdsEnabled: row.isAdsEnabled,
    isDisabled: row.isDisabled,
    supportedDevices: devicesOf(row.supportedDevices),
    sortOrder: row.sortOrder,
    releasedAt: row.releasedAt === null ? null : row.releasedAt.toISOString().slice(0, 10),
    publishedAt: isoOrNull(row.publishedAt),
    scheduledPublishAt: isoOrNull(row.scheduledPublishAt),
    contentUpdatedAt: isoOrNull(row.contentUpdatedAt),
    playsCount: Number(row.playsCount),
    likesCount: Number(row.likesCount),
    dislikesCount: Number(row.dislikesCount),
    favoritesCount: Number(row.favoritesCount),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: isoOrNull(row.deletedAt),
  };
}

export function toAdminGameListItem(row: GameListRow, publicUrls: Urls): AdminGameListItem {
  const [icon] = row.media;
  const [latestBuild] = row.builds;
  return {
    id: row.id,
    gameKey: row.gameKey,
    slug: row.slug,
    title: row.title,
    status: row.status,
    integrationMethod: row.integrationMethod,
    gameType: row.gameType,
    primaryCategory: row.primaryCategory,
    iconUrl: icon === undefined ? null : toMediaAssetSummary(icon.mediaAsset, publicUrls).url,
    activeBuildVersion: row.activeBuild?.versionNumber ?? null,
    latestBuildStatus: latestBuild?.status ?? null,
    developerName: row.developerName,
    isFeatured: row.isFeatured,
    isDisabled: row.isDisabled,
    externalCheckFailures: row.externalCheckFailures,
    sortOrder: row.sortOrder,
    playsCount: Number(row.playsCount),
    publishedAt: isoOrNull(row.publishedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: isoOrNull(row.deletedAt),
  };
}

/**
 * The game's runtime configuration, or, while it has no row, the defaults (`updatedAt: null`): the site's
 * player defaults, settings group `games` (`defaultRuntimeConfigOf`, P7-BE-10).
 */
export function toRuntimeConfig(row: RuntimeConfigRow): RuntimeConfig;
export function toRuntimeConfig(
  row: RuntimeConfigRow | null,
  defaults: RuntimeConfig,
): RuntimeConfig;
export function toRuntimeConfig(
  row: RuntimeConfigRow | null,
  defaults?: RuntimeConfig,
): RuntimeConfig {
  if (row === null) {
    return RuntimeConfigSchema.parse({ ...defaults, updatedAt: null });
  }
  // Every value was checked by the same schema before it was written.
  return RuntimeConfigSchema.parse({
    aspectRatio: row.aspectRatio,
    orientation: row.orientation,
    isFullscreenAllowed: row.isFullscreenAllowed,
    isDesktopOnly: row.isDesktopOnly,
    loadingTimeoutSeconds: row.loadingTimeoutSeconds,
    iframePermissions: row.iframePermissions,
    sandboxFlags: row.sandboxFlags,
    isCrossOriginIsolated: row.isCrossOriginIsolated,
    networkAllowlist: row.networkAllowlist,
    extraHeaders: row.extraHeaders,
    runtimeParameters: row.runtimeParameters,
    sdkCapabilities: row.sdkCapabilities,
    minMemoryMb: row.minMemoryMb,
    updatedAt: row.updatedAt.toISOString(),
  });
}
