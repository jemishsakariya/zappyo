/**
 * Media asset URLs, shared by every module that shows media (the media library, games, later categories
 * and pages). The database holds variant keys; they become URLs on the assets host only here.
 */
import type { PublicUrls } from '@zappyo/storage';
import {
  MediaVariantRecordsSchema,
  type MediaAssetSummary,
  type MediaKind,
  type MediaStatus,
  type MediaVariant,
} from '@zappyo/validation';

/** The media asset columns these helpers read. */
export interface MediaAssetUrlFields {
  id: string;
  kind: MediaKind;
  status: MediaStatus;
  width: number | null;
  height: number | null;
  altText: string;
  variants: unknown;
}

/** Every stored variant as a URL. A `variants` value that does not match the schema gives none. */
export function variantsOf(
  asset: Pick<MediaAssetUrlFields, 'variants'>,
  publicUrls: Pick<PublicUrls, 'media'>,
): MediaVariant[] {
  const parsed = MediaVariantRecordsSchema.safeParse(asset.variants);
  if (!parsed.success) {
    return [];
  }
  return parsed.data.map(({ format, width, height, sizeBytes, key }) => ({
    format,
    width,
    height,
    sizeBytes,
    url: publicUrls.media(key),
  }));
}

/** The URL to show: the widest WebP variant (every browser reads WebP), or `null` before processing. */
export function mainUrlOf(variants: readonly MediaVariant[]): string | null {
  let widest: MediaVariant | null = null;
  for (const variant of variants) {
    if (variant.format === 'webp' && (widest === null || variant.width > widest.width)) {
      widest = variant;
    }
  }
  return widest?.url ?? null;
}

/**
 * The storage key of the variant `mainUrlOf` shows (the widest WebP), or `null` before processing. Only for
 * settings that keep a key (decision 0004); responses carry URLs.
 */
export function mainKeyOf(asset: Pick<MediaAssetUrlFields, 'variants'>): string | null {
  const parsed = MediaVariantRecordsSchema.safeParse(asset.variants);
  if (!parsed.success) {
    return null;
  }
  let widest: { width: number; key: string } | null = null;
  for (const variant of parsed.data) {
    if (variant.format === 'webp' && (widest === null || variant.width > widest.width)) {
      widest = variant;
    }
  }
  return widest?.key ?? null;
}

/** An image's main URL for the public, or `null` when there is none or it is not processed yet. */
export function readyImageUrlOf(
  image: { status: string; variants: unknown } | null,
  publicUrls: Pick<PublicUrls, 'media'>,
): string | null {
  return image === null || image.status !== 'READY'
    ? null
    : mainUrlOf(variantsOf(image, publicUrls));
}

/** The short asset shape that responses embed (`MediaAssetSummarySchema`). */
export function toMediaAssetSummary(
  asset: MediaAssetUrlFields,
  publicUrls: Pick<PublicUrls, 'media'>,
): MediaAssetSummary {
  return {
    id: asset.id,
    kind: asset.kind,
    status: asset.status,
    url: mainUrlOf(variantsOf(asset, publicUrls)),
    width: asset.width,
    height: asset.height,
    altText: asset.altText,
  };
}
