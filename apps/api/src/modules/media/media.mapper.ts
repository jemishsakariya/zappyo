/** Turns media rows into the admin contract. Variant keys become URLs on the assets host here. */
import type { PublicUrls } from '@zappyo/storage';
import type { AdminMediaAsset } from '@zappyo/validation';

import { mainUrlOf, variantsOf } from '../../common/media/media-urls.js';
import type { MediaAssetRow } from './media.repository.js';

export function toAdminMediaAsset(
  row: MediaAssetRow,
  publicUrls: Pick<PublicUrls, 'media'>,
): AdminMediaAsset {
  const variants = variantsOf(row, publicUrls);
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    url: mainUrlOf(variants),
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
