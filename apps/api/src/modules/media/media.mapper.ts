/** Turns media rows into the admin contract. Variant keys become URLs on the assets host here. */
import type { PublicUrls } from '@zappyo/storage';
import {
  MediaVariantRecordsSchema,
  type AdminMediaAsset,
  type MediaVariantRecord,
} from '@zappyo/validation';

import type { MediaAssetRow } from './media.repository.js';

/** The stored variants; a row that does not match the schema has none (it is logged by the worker). */
function variantsOf(row: MediaAssetRow): MediaVariantRecord[] {
  const parsed = MediaVariantRecordsSchema.safeParse(row.variants);
  return parsed.success ? parsed.data : [];
}

export function toAdminMediaAsset(
  row: MediaAssetRow,
  publicUrls: Pick<PublicUrls, 'media'>,
): AdminMediaAsset {
  const variants = variantsOf(row).map(({ format, width, height, sizeBytes, key }) => ({
    format,
    width,
    height,
    sizeBytes,
    url: publicUrls.media(key),
  }));
  // The widest WebP is the one the admin panel shows (WebP is the format every browser reads).
  const widest = variants
    .filter((variant) => variant.format === 'webp')
    .reduce<(typeof variants)[number] | null>(
      (best, variant) => (best === null || variant.width > best.width ? variant : best),
      null,
    );
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    url: widest?.url ?? null,
    width: row.width,
    height: row.height,
    altText: row.altText,
    originalFileName: row.originalFileName,
    mimeType: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    title: row.title,
    variants,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
