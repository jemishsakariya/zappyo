/**
 * Contracts of the build routes, `/v1/admin/games/{gameId}/builds…` and the proxy's internal checks
 * (kyp/backend/api-design.md, game-builds), and the shapes of the JSON columns of `game_builds`.
 */
import { z } from 'zod';

import { RelativeFilePathSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { BuildStatusSchema } from '../common/statuses.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import { GameTypeSchema } from '../games/game-enums.js';

/** The stages of BE-0004, in the order they run. */
export const BUILD_PROCESSING_STAGES = [
  'DOWNLOAD',
  'ARCHIVE_CHECK',
  'MALWARE_SCAN',
  'EXTRACT',
  'FILE_CHECK',
  'DETECT',
  'CONFIGURE',
  'STORE',
  'FINALIZE',
] as const;
export const BuildProcessingStageSchema = z.enum(BUILD_PROCESSING_STAGES);

/** `game_builds.error_code` values (game-pipeline.md section 14). */
export const BUILD_ERROR_CODES = [
  'INVALID_ARCHIVE',
  'ARCHIVE_TOO_LARGE',
  'TOO_MANY_FILES',
  'ZIP_BOMB_SUSPECTED',
  'UNSAFE_PATH',
  'UNSAFE_FILE_TYPE',
  'MALWARE_DETECTED',
  'SCAN_UNAVAILABLE',
  'ENTRY_POINT_NOT_FOUND',
  'UNSUPPORTED_BUILD',
  'STORAGE_UNAVAILABLE',
  'CHECKSUM_MISMATCH',
  'CANCELLED',
  'PROCESSING_TIMEOUT',
  /** Something unexpected failed on every attempt; the log has the details. Retry may help. */
  'PROCESSING_ERROR',
] as const;
export const BuildErrorCodeSchema = z.enum(BUILD_ERROR_CODES);

// ── JSON columns ──────────────────────────────────────────────────────────────────────────────────────

/** One line of `processing_log`. */
export const ProcessingLogEntrySchema = z.strictObject({
  stage: BuildProcessingStageSchema.nullable(),
  at: z.iso.datetime(),
  message: z.string().max(1_000),
});
export const ProcessingLogSchema = z.array(ProcessingLogEntrySchema);

/** `detection_details`: what the engine detectors saw (advisory, game-pipeline.md section 8). */
export const DetectionDetailsSchema = z.strictObject({
  gameType: GameTypeSchema,
  /** 0 to 1. */
  confidence: z.number().min(0).max(1),
  evidence: z.array(z.string().max(300)).max(50),
  /** HTML files that could be the entry point, when it was not clear. */
  entryPointCandidates: z.array(z.string()).max(50),
});

export const SCAN_FINDING_SEVERITIES = ['ADVISORY', 'BLOCK'] as const;

/** One script-heuristic or file-check finding. Only `BLOCK` findings reject a build. */
export const ScanFindingSchema = z.strictObject({
  rule: z.string().max(100),
  severity: z.enum(SCAN_FINDING_SEVERITIES),
  path: z.string().max(1_024),
  message: z.string().max(500),
});

/** `scan_result`: what the checks found, shown to the reviewer (game-pipeline.md section 6). */
export const ScanResultSchema = z.strictObject({
  malware: z.strictObject({
    status: z.enum(['CLEAN', 'INFECTED']),
    /** The signature name ClamAV reported for an infected file. */
    signature: z.string().max(200).nullable(),
    path: z.string().max(1_024).nullable(),
  }),
  /** Files refused by type or by their content (executables). */
  forbiddenFiles: z.array(z.string().max(1_024)).max(500),
  /** Files with extensions not in the content-type map; served as `application/octet-stream`. */
  unknownFileTypes: z.array(z.string().max(1_024)).max(500),
  findings: z.array(ScanFindingSchema).max(500),
  /** OS leftovers skipped while extracting (`__MACOSX/`, `.DS_Store`, …). */
  skippedFiles: z.array(z.string().max(1_024)).max(500),
});

// ── Responses ─────────────────────────────────────────────────────────────────────────────────────────

/** One build in the version history. */
export const AdminBuildSummarySchema = z.object({
  id: IdSchema,
  gameId: IdSchema,
  versionNumber: z.number().int().min(1),
  status: BuildStatusSchema,
  processingStage: BuildProcessingStageSchema.nullable(),
  progressPercent: z.number().int().min(0).max(100),
  /** Whether this is the game's active build. */
  isActive: z.boolean(),
  entryPoint: z.string().nullable(),
  detectedGameType: GameTypeSchema.nullable(),
  gameTypeOverride: GameTypeSchema.nullable(),
  fileCount: z.number().int().min(0).nullable(),
  totalSizeBytes: z.number().int().min(0).nullable(),
  errorCode: BuildErrorCodeSchema.nullable(),
  errorMessage: z.string().nullable(),
  versionNote: z.string(),
  uploadedBy: z.object({ id: IdSchema, displayName: z.string() }).nullable(),
  processedAt: z.iso.datetime().nullable(),
  activatedAt: z.iso.datetime().nullable(),
  filesDeletedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** `GET …/builds/{buildId}`: polled while the build is processed. */
export const AdminBuildSchema = AdminBuildSummarySchema.extend({
  isCancelRequested: z.boolean(),
  detectionDetails: DetectionDetailsSchema.nullable(),
  scanResult: ScanResultSchema.nullable(),
  processingLog: ProcessingLogSchema,
});

export const ListBuildsQuerySchema = PaginationQuerySchema;

export const BuildParamsSchema = z.object({ gameId: IdSchema, buildId: IdSchema });

/** `PATCH …/builds/{buildId}`: a new entry point or engine takes effect on the next retry. */
export const UpdateBuildBodySchema = z
  .strictObject({
    entryPoint: RelativeFilePathSchema.nullable().optional(),
    gameTypeOverride: GameTypeSchema.nullable().optional(),
    versionNote: z.string().trim().max(500, 'Use at most 500 characters.').optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `POST …/preview-token`: a private preview URL, valid for 15 minutes (game-pipeline.md section 11). */
export const PreviewTokenSchema = z.object({
  url: z.url(),
  expiresAt: z.iso.datetime(),
});

/** `POST …/activate`: the pointer after the switch (BE-0005). */
export const ActivateBuildResultSchema = z.object({
  gameId: IdSchema,
  activeBuildId: IdSchema,
  previousBuildId: IdSchema.nullable(),
});

// ── Build housekeeping started by the worker (decision BE-0010) ───────────────────────────────────────

/**
 * `POST /internal/purge-inactive-builds`, daily: deletes the files of inactive builds beyond the
 * retention setting, with the same function and rules as the admin's delete. The ids of the builds whose
 * deletion started.
 */
export const INTERNAL_PURGE_INACTIVE_BUILDS_PATH = '/internal/purge-inactive-builds';
export const PurgedBuildsSchema = z.object({ deleted: z.array(IdSchema) });

/**
 * `POST /internal/requeue-stuck-builds`, every 5 minutes: queues `process-build` again for builds that
 * have waited (`QUEUED`) for more than a few minutes, because their job could not be added (Redis down).
 */
export const INTERNAL_REQUEUE_STUCK_BUILDS_PATH = '/internal/requeue-stuck-builds';
export const RequeuedBuildsSchema = z.object({ requeued: z.array(IdSchema) });

// ── Internal checks from the proxy (infrastructure/proxy/README.md) ──────────────────────────────────

/**
 * The request headers of `GET /internal/game-origin-check`. Node lowercases header names. The path is
 * still percent-encoded, exactly as in the URL. `X-Internal-Secret` is checked before this schema.
 */
export const GameOriginCheckHeadersSchema = z.object({
  'x-zappyo-host': z.string().min(1).max(255),
  'x-zappyo-game-key': z.string().regex(/^[a-z0-9]{4,32}$/),
  'x-zappyo-build-id': IdSchema,
  'x-zappyo-file-path': z.string().min(1).max(4_096),
});

/** `GET /internal/preview-check` has the same headers plus the token from the path. */
export const PreviewCheckHeadersSchema = GameOriginCheckHeadersSchema.extend({
  'x-zappyo-preview-token': z.string().min(1).max(1_024),
});

/** Response headers of an allowed check; the proxy turns them into the real headers. */
export const GAME_CHECK_RESPONSE_HEADERS = {
  contentSecurityPolicy: 'x-zappyo-content-security-policy',
  permissionsPolicy: 'x-zappyo-permissions-policy',
  crossOriginIsolation: 'x-zappyo-cross-origin-isolation',
  /**
   * Preview checks only: the storage folder the proxy serves the preview from, without a trailing slash:
   * `games/{gameKey}/builds/{buildId}` or `submissions/{submissionId}/builds/{buildId}` (decision 0028
   * section 5). The proxy checks its form and that it names the requested build.
   */
  previewPrefix: 'x-zappyo-preview-prefix',
} as const;

export type BuildProcessingStage = z.infer<typeof BuildProcessingStageSchema>;
export type BuildErrorCode = z.infer<typeof BuildErrorCodeSchema>;
export type ProcessingLogEntry = z.infer<typeof ProcessingLogEntrySchema>;
export type DetectionDetails = z.infer<typeof DetectionDetailsSchema>;
export type ScanFinding = z.infer<typeof ScanFindingSchema>;
export type ScanResult = z.infer<typeof ScanResultSchema>;
export type AdminBuildSummary = z.infer<typeof AdminBuildSummarySchema>;
export type AdminBuild = z.infer<typeof AdminBuildSchema>;
export type UpdateBuildBody = z.infer<typeof UpdateBuildBodySchema>;
export type PreviewToken = z.infer<typeof PreviewTokenSchema>;
export type ActivateBuildResult = z.infer<typeof ActivateBuildResultSchema>;
export type GameOriginCheckHeaders = z.infer<typeof GameOriginCheckHeadersSchema>;
export type PreviewCheckHeaders = z.infer<typeof PreviewCheckHeadersSchema>;
export type PurgedBuilds = z.infer<typeof PurgedBuildsSchema>;
export type RequeuedBuilds = z.infer<typeof RequeuedBuildsSchema>;
