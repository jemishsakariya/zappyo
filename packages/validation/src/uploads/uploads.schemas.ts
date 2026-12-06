/**
 * Contracts of the upload session routes, `/v1/admin/upload-sessions…` (kyp/backend/api-design.md,
 * uploads; kyp/backend/game-pipeline.md section 4). The browser sends files straight to the quarantine
 * bucket with signed URLs; the API only signs and checks. The real size limits are in the `uploads`
 * settings group (P2-BE-05); the caps here only stop absurd requests.
 */
import { z } from 'zod';

import {
  RelativeFilePathSchema,
  Sha256HexSchema,
  UploadFileNameSchema,
} from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { MediaUploadMimeTypeSchema } from '../media/media.schemas.js';

export const UPLOAD_PURPOSES = ['GAME_BUILD', 'MEDIA', 'SUBMISSION_FILE'] as const;
export const UploadPurposeSchema = z.enum(UPLOAD_PURPOSES);

export const UPLOAD_KINDS = ['ZIP', 'FOLDER', 'SINGLE_FILE'] as const;
export const UploadKindSchema = z.enum(UPLOAD_KINDS);

export const UPLOAD_STATUSES = ['OPEN', 'COMPLETED', 'ABORTED', 'EXPIRED'] as const;
export const UploadStatusSchema = z.enum(UPLOAD_STATUSES);

/** S3 multipart rules: parts are numbered 1 to 10,000; every part but the last is at least 5 MiB. */
export const MULTIPART_MAX_PARTS = 10_000;
export const MULTIPART_MIN_PART_SIZE_BYTES = 5 * 1024 * 1024;
/** Parts stay under Cloudflare's request size limit (P2-BE-05). */
export const MULTIPART_MAX_PART_SIZE_BYTES = 64 * 1024 * 1024;
/** One `…/parts` request signs at most this many parts or files. */
export const MAX_SIGNED_URLS_PER_REQUEST = 100;
/** The hardest cap on a declared size: 20 GB. The `uploads` settings group sets the real limit. */
const MAX_DECLARED_SIZE_BYTES = 20 * 1024 * 1024 * 1024;
/** The hardest cap on a folder's file count. The `uploads` settings group sets the real limit. */
const MAX_MANIFEST_FILES = 100_000;

const DeclaredSizeSchema = z.number().int().min(1).max(MAX_DECLARED_SIZE_BYTES);

/** One file of a folder upload, as the browser declares it before anything is signed. */
export const FolderManifestEntrySchema = z.strictObject({
  relativePath: RelativeFilePathSchema,
  sizeBytes: z.number().int().min(0).max(MAX_DECLARED_SIZE_BYTES),
});

export const FolderManifestSchema = z
  .array(FolderManifestEntrySchema)
  .min(1, 'The folder is empty.')
  .max(MAX_MANIFEST_FILES)
  .refine(
    (entries) => new Set(entries.map((entry) => entry.relativePath)).size === entries.length,
    'Each path may appear once.',
  );

/** `POST /v1/admin/upload-sessions`: one shape per purpose and kind. */
export const CreateUploadSessionBodySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    purpose: z.literal('GAME_BUILD'),
    kind: z.literal('ZIP'),
    gameId: IdSchema,
    fileName: UploadFileNameSchema.refine((name) => /\.zip$/i.test(name), 'Choose a .zip file.'),
    sizeBytes: DeclaredSizeSchema,
    /** When given, the worker checks the stored file against it (`CHECKSUM_MISMATCH`). */
    checksumSha256: Sha256HexSchema.optional(),
  }),
  z.strictObject({
    purpose: z.literal('GAME_BUILD'),
    kind: z.literal('FOLDER'),
    gameId: IdSchema,
    /** The name of the folder the admin chose, for the history. */
    fileName: UploadFileNameSchema,
    manifest: FolderManifestSchema,
  }),
  z.strictObject({
    purpose: z.literal('MEDIA'),
    kind: z.literal('SINGLE_FILE'),
    fileName: UploadFileNameSchema,
    mimeType: MediaUploadMimeTypeSchema,
    sizeBytes: DeclaredSizeSchema,
    checksumSha256: Sha256HexSchema.optional(),
  }),
]);

export const UploadSessionParamsSchema = z.object({ uploadSessionId: IdSchema });

/** A part that already arrived, for resuming (ZIP and single-file uploads). */
export const UploadedPartSchema = z.object({
  partNumber: z.number().int().min(1).max(MULTIPART_MAX_PARTS),
  sizeBytes: z.number().int().min(0),
  etag: z.string(),
});

export const UploadSessionSchema = z.object({
  id: IdSchema,
  purpose: UploadPurposeSchema,
  kind: UploadKindSchema,
  status: UploadStatusSchema,
  gameId: IdSchema.nullable(),
  fileName: z.string(),
  declaredSizeBytes: z.number().int().min(0),
  /** Multipart uploads: the size of every part but the last, and how many parts there are. */
  partSizeBytes: z.number().int().min(1).nullable(),
  partCount: z.number().int().min(1).nullable(),
  expiresAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

/** `GET …/{uploadSessionId}`: what already arrived, so an interrupted upload resumes. */
export const UploadSessionDetailSchema = UploadSessionSchema.extend({
  uploadedParts: z.array(UploadedPartSchema),
  /** Folder uploads: the manifest paths that are already in storage. */
  uploadedFiles: z.array(z.string()),
});

/** `POST …/parts`: signed URLs for part numbers (multipart) or for manifest paths (folder). */
export const SignUploadPartsBodySchema = z.union([
  z.strictObject({
    partNumbers: z
      .array(z.number().int().min(1).max(MULTIPART_MAX_PARTS))
      .min(1)
      .max(MAX_SIGNED_URLS_PER_REQUEST)
      .refine((numbers) => new Set(numbers).size === numbers.length, 'Each part may appear once.'),
  }),
  z.strictObject({
    relativePaths: z
      .array(RelativeFilePathSchema)
      .min(1)
      .max(MAX_SIGNED_URLS_PER_REQUEST)
      .refine((paths) => new Set(paths).size === paths.length, 'Each path may appear once.'),
  }),
]);

export const SignedUploadUrlSchema = z.object({
  /** Set for multipart parts. */
  partNumber: z.number().int().min(1).nullable(),
  /** Set for folder files. */
  relativePath: z.string().nullable(),
  /** A `PUT` URL on the public storage endpoint for this one part or file. */
  url: z.url(),
  expiresAt: z.iso.datetime(),
});
export const SignedUploadUrlsSchema = z.object({ data: z.array(SignedUploadUrlSchema) });

/** `POST …/complete`: multipart uploads list their parts; folder uploads send an empty object. */
export const CompleteUploadSessionBodySchema = z.union([
  z.strictObject({
    parts: z
      .array(
        z.strictObject({
          partNumber: z.number().int().min(1).max(MULTIPART_MAX_PARTS),
          etag: z.string().min(1).max(200),
        }),
      )
      .min(1)
      .max(MULTIPART_MAX_PARTS),
  }),
  z.strictObject({}),
]);

/**
 * `GET /v1/admin/upload-limits`: the limits an uploader sees before choosing a file (P2-BE-28), from the
 * `uploads` settings group. Readable with `builds.upload` or `media.manage`.
 */
export const UploadLimitsSchema = z.object({
  maxArchiveBytes: z.number().int().min(1),
  maxExtractedBytes: z.number().int().min(1),
  maxFileCount: z.number().int().min(1),
  maxSingleFileBytes: z.number().int().min(1),
  maxMediaBytes: z.number().int().min(1),
});

/** `202` from `…/complete`: what was created and queued. */
export const CompletedUploadSchema = z.object({
  uploadSessionId: IdSchema,
  /** Game uploads: the new build, `QUEUED`. */
  buildId: IdSchema.nullable(),
  /** Media uploads: the new asset, `PROCESSING`. */
  mediaAssetId: IdSchema.nullable(),
});

export type UploadPurpose = z.infer<typeof UploadPurposeSchema>;
export type UploadKind = z.infer<typeof UploadKindSchema>;
export type UploadStatus = z.infer<typeof UploadStatusSchema>;
export type FolderManifestEntry = z.infer<typeof FolderManifestEntrySchema>;
export type CreateUploadSessionBody = z.infer<typeof CreateUploadSessionBodySchema>;
export type UploadedPart = z.infer<typeof UploadedPartSchema>;
export type UploadSession = z.infer<typeof UploadSessionSchema>;
export type UploadSessionDetail = z.infer<typeof UploadSessionDetailSchema>;
export type SignUploadPartsBody = z.infer<typeof SignUploadPartsBodySchema>;
export type SignedUploadUrl = z.infer<typeof SignedUploadUrlSchema>;
export type CompleteUploadSessionBody = z.infer<typeof CompleteUploadSessionBodySchema>;
export type CompletedUpload = z.infer<typeof CompletedUploadSchema>;
export type UploadLimits = z.infer<typeof UploadLimitsSchema>;
