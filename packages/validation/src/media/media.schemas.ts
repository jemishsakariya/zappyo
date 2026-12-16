/**
 * Contracts of the media library routes, `/v1/admin/media…` (kyp/backend/api-design.md, media), and the
 * shape of `media_assets.variants`. Files are uploaded through the upload sessions with purpose `MEDIA`.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { sortValues } from '../common/sort.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';

export const MEDIA_KINDS = ['IMAGE', 'VIDEO', 'GIF'] as const;
export const MediaKindSchema = z.enum(MEDIA_KINDS);

export const MEDIA_STATUSES = ['PROCESSING', 'READY', 'FAILED'] as const;
export const MediaStatusSchema = z.enum(MEDIA_STATUSES);

/** The widths images are resized to (kyp/backend/storage.md section 3). */
export const MEDIA_VARIANT_WIDTHS = [320, 640, 1280] as const;
export const MEDIA_VARIANT_FORMATS = ['webp', 'avif'] as const;

/**
 * What a media upload may declare. The worker checks the real content (sharp decodes images); the declared
 * type only decides how it is processed. SVG is refused at launch (kyp/backend/security.md).
 */
export const MEDIA_UPLOAD_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
  'video/mp4',
  'video/webm',
] as const;
export const MediaUploadMimeTypeSchema = z.enum(MEDIA_UPLOAD_MIME_TYPES);

/** The extension of the stored original (`original.<ext>`), by declared type. Never from the file name. */
export const MEDIA_ORIGINAL_EXTENSIONS: { readonly [Type in MediaUploadMimeType]: string } = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

/** Is this a type `MEDIA_UPLOAD_MIME_TYPES` allows? */
export function isMediaUploadMimeType(value: string): value is MediaUploadMimeType {
  return MEDIA_UPLOAD_MIME_TYPES.some((type) => type === value);
}

/** One generated file, as stored in `media_assets.variants`: a storage key, never a URL. */
export const MediaVariantRecordSchema = z.strictObject({
  format: z.enum(MEDIA_VARIANT_FORMATS),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  sizeBytes: z.number().int().min(0),
  key: z.string().min(1),
});
export const MediaVariantRecordsSchema = z.array(MediaVariantRecordSchema);

/** One generated file as the API returns it: the key turned into a URL on the assets host. */
export const MediaVariantSchema = z.object({
  format: z.enum(MEDIA_VARIANT_FORMATS),
  width: z.number().int(),
  height: z.number().int(),
  sizeBytes: z.number().int(),
  url: z.url(),
});

/** The asset fields every response shows. `url` is the widest variant, or empty while processing. */
export const MediaAssetSummarySchema = z.object({
  id: IdSchema,
  kind: MediaKindSchema,
  status: MediaStatusSchema,
  url: z.url().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  altText: z.string(),
});

/** Where an asset is used; deleting it is refused while this list is not empty. */
export const MediaUsageSchema = z.object({
  type: z.enum(['GAME', 'CATEGORY', 'COLLECTION', 'AD_CAMPAIGN']),
  id: IdSchema,
  title: z.string(),
  /** The game media role, `ICON` / `BANNER` for a category, `COVER` for a collection, `IMAGE` for an ad campaign. */
  role: z.string(),
});

export const AdminMediaAssetSchema = MediaAssetSummarySchema.extend({
  originalFileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().min(0),
  title: z.string(),
  variants: z.array(MediaVariantSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** `GET /v1/admin/media/{mediaAssetId}` adds where the asset is used. */
export const AdminMediaAssetDetailSchema = AdminMediaAssetSchema.extend({
  usage: z.array(MediaUsageSchema),
});

export const MEDIA_SORT_FIELDS = ['createdAt', 'title', 'sizeBytes'] as const;

export const ListMediaQuerySchema = PaginationQuerySchema.extend({
  kind: MediaKindSchema.optional(),
  status: MediaStatusSchema.optional(),
  /** Part of the title, alt text or original file name. */
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(sortValues(MEDIA_SORT_FIELDS)).default('-createdAt'),
});

export const MediaAssetParamsSchema = z.object({ mediaAssetId: IdSchema });

export const UpdateMediaAssetBodySchema = z
  .strictObject({
    altText: z.string().trim().max(300, 'Use at most 300 characters.').optional(),
    title: z.string().trim().max(120, 'Use at most 120 characters.').optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

export type MediaKind = z.infer<typeof MediaKindSchema>;
export type MediaStatus = z.infer<typeof MediaStatusSchema>;
export type MediaUploadMimeType = z.infer<typeof MediaUploadMimeTypeSchema>;
export type MediaVariantRecord = z.infer<typeof MediaVariantRecordSchema>;
export type MediaVariant = z.infer<typeof MediaVariantSchema>;
export type MediaAssetSummary = z.infer<typeof MediaAssetSummarySchema>;
export type MediaUsage = z.infer<typeof MediaUsageSchema>;
export type AdminMediaAsset = z.infer<typeof AdminMediaAssetSchema>;
export type AdminMediaAssetDetail = z.infer<typeof AdminMediaAssetDetailSchema>;
export type ListMediaQuery = z.infer<typeof ListMediaQuerySchema>;
export type UpdateMediaAssetBody = z.infer<typeof UpdateMediaAssetBodySchema>;
