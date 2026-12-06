/**
 * Turns build rows into the admin contract (`AdminBuild`, `AdminBuildSummary`). The JSON columns are
 * written by the worker and read through their schemas: a value that does not match (an older shape) is
 * shown as empty rather than failing the page.
 */
import {
  BuildErrorCodeSchema,
  DetectionDetailsSchema,
  ProcessingLogSchema,
  ScanResultSchema,
  type AdminBuild,
  type AdminBuildSummary,
} from '@zappyo/validation';

import type { BuildRow } from './game-builds.repository.js';

function isoOrNull(date: Date | null): string | null {
  return date === null ? null : date.toISOString();
}

export function toAdminBuildSummary(row: BuildRow): AdminBuildSummary {
  const errorCode = BuildErrorCodeSchema.safeParse(row.errorCode);
  return {
    id: row.id,
    gameId: row.gameId,
    versionNumber: row.versionNumber,
    status: row.status,
    processingStage: row.processingStage,
    progressPercent: row.progressPercent,
    isActive: row.activeFor !== null,
    entryPoint: row.entryPoint,
    detectedGameType: row.detectedGameType,
    gameTypeOverride: row.gameTypeOverride,
    fileCount: row.fileCount,
    totalSizeBytes: row.totalSizeBytes === null ? null : Number(row.totalSizeBytes),
    errorCode: errorCode.success ? errorCode.data : null,
    errorMessage: row.errorMessage,
    versionNote: row.versionNote,
    uploadedBy: row.uploadedByAdmin,
    processedAt: isoOrNull(row.processedAt),
    activatedAt: isoOrNull(row.activatedAt),
    filesDeletedAt: isoOrNull(row.filesDeletedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminBuild(row: BuildRow): AdminBuild {
  const detection = DetectionDetailsSchema.safeParse(row.detectionDetails);
  const scan = ScanResultSchema.safeParse(row.scanResult);
  const log = ProcessingLogSchema.safeParse(row.processingLog);
  return {
    ...toAdminBuildSummary(row),
    isCancelRequested: row.isCancelRequested,
    detectionDetails: detection.success ? detection.data : null,
    scanResult: scan.success ? scan.data : null,
    processingLog: log.success ? log.data : [],
  };
}

/** What the audit log keeps of a build. */
export function auditSnapshot(row: BuildRow): Record<string, unknown> {
  return {
    versionNumber: row.versionNumber,
    status: row.status,
    entryPoint: row.entryPoint,
    gameTypeOverride: row.gameTypeOverride,
    versionNote: row.versionNote,
  };
}
