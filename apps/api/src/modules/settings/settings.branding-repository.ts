/**
 * Database queries for the admin branding settings (decision 0026's pattern): the media library images the
 * `branding` group points at. The group itself is read and saved by the settings engine.
 */
import type { DatabaseClient } from '@zappyo/database';

const IMAGE_SELECT = {
  id: true,
  kind: true,
  status: true,
  width: true,
  height: true,
  altText: true,
  variants: true,
} as const;

/** A media library image that is not deleted, whatever its processing status. */
async function findImageRow(
  database: DatabaseClient,
  where: { id: string } | { storagePrefix: string },
) {
  return database.mediaAsset.findFirst({
    where: { ...where, deletedAt: null, kind: 'IMAGE' },
    select: IMAGE_SELECT,
  });
}

export type BrandingImageRow = NonNullable<Awaited<ReturnType<typeof findImageRow>>>;

export interface BrandingRepository {
  findImage(database: DatabaseClient, mediaAssetId: string): Promise<BrandingImageRow | null>;
  /** The image a stored media key belongs to (`media/…/{assetId}/w1200.webp` lives under its prefix). */
  findImageByKey(database: DatabaseClient, key: string): Promise<BrandingImageRow | null>;
}

export function createBrandingRepository(): BrandingRepository {
  return {
    async findImage(database, mediaAssetId) {
      return findImageRow(database, { id: mediaAssetId });
    },

    async findImageByKey(database, key) {
      return findImageRow(database, { storagePrefix: key.slice(0, key.lastIndexOf('/') + 1) });
    },
  };
}
