/**
 * Turns submission rows into the admin contracts. Storage keys never leave the API: an image is served by
 * `…/files/{fileId}/image` and a download by a short signed URL (decision 0028 section 9).
 */
import {
  SubmissionFileScanResultSchema,
  type AdminSubmission,
  type AdminSubmissionFile,
  type AdminSubmissionListItem,
  type SubmissionFileScanResult,
} from '@zappyo/validation';

import type {
  SubmissionDetailRow,
  SubmissionFileRow,
  SubmissionListRow,
  SubmissionRow,
} from './submissions.repository.js';
import { allowsPreview, scanSummaryOf } from './submissions.rules.js';

/** The stored scan result, or `null` when there is none (or it cannot be read). */
export function scanResultOf(
  file: Pick<SubmissionFileRow, 'scanResult'>,
): SubmissionFileScanResult | null {
  const parsed = SubmissionFileScanResultSchema.safeParse(file.scanResult);
  return parsed.success ? parsed.data : null;
}

/** An icon or screenshot whose checked WebP copy can be shown. */
export function hasImagePreview(file: SubmissionFileRow): boolean {
  return file.role !== 'GAME_ZIP' && file.scanStatus === 'CLEAN' && file.filesDeletedAt === null;
}

/** The game ZIP whose preview build can be played, if the submission still allows a preview. */
export function previewableFileOf(
  submission: Pick<SubmissionRow, 'status' | 'previewKey'>,
  files: readonly SubmissionFileRow[],
): (SubmissionFileRow & { previewBuildId: string; previewEntryPoint: string }) | null {
  if (!allowsPreview(submission.status) || submission.previewKey === null) {
    return null;
  }
  for (const file of files) {
    const { previewBuildId, previewEntryPoint } = file;
    if (
      file.role === 'GAME_ZIP' &&
      file.scanStatus === 'CLEAN' &&
      file.previewStatus === 'READY' &&
      file.filesDeletedAt === null &&
      previewBuildId !== null &&
      previewEntryPoint !== null
    ) {
      return { ...file, previewBuildId, previewEntryPoint };
    }
  }
  return null;
}

function developerOf(row: SubmissionRow): AdminSubmissionListItem['developer'] {
  const { developer } = row;
  return {
    id: developer.id,
    name: developer.name,
    contactName: developer.contactName,
    email: developer.email,
    website: developer.website,
    isEmailVerified: developer.isEmailVerified,
  };
}

export function toAdminSubmissionListItem(row: SubmissionListRow): AdminSubmissionListItem {
  return {
    id: row.id,
    gameTitle: row.gameTitle,
    gameType: row.gameType,
    status: row.status,
    developer: developerOf(row),
    scanSummary: scanSummaryOf(row.files.map((file) => file.scanStatus)),
    duplicateOfSubmissionId: row.duplicateOfSubmissionId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminSubmissionFile(file: SubmissionFileRow): AdminSubmissionFile {
  const scanResult = scanResultOf(file);
  return {
    id: file.id,
    role: file.role,
    fileName: file.fileName,
    sizeBytes: Number(file.sizeBytes),
    checksumSha256: file.checksumSha256,
    sortOrder: file.sortOrder,
    mimeType: file.mimeType,
    width: file.width,
    height: file.height,
    scanStatus: file.scanStatus,
    scanResult,
    hasImagePreview: hasImagePreview(file),
    previewStatus: file.previewStatus,
    previewEntryPoint: file.previewEntryPoint,
    previewEngine: file.previewEngine,
    previewRuntimeConfig:
      file.previewStatus === 'READY' ? (scanResult?.previewRuntimeConfig ?? null) : null,
    filesDeletedAt: file.filesDeletedAt?.toISOString() ?? null,
    createdAt: file.createdAt.toISOString(),
  };
}

export function toAdminSubmission(row: SubmissionDetailRow): AdminSubmission {
  return {
    ...toAdminSubmissionListItem(row),
    description: row.description,
    proposedCategories: row.proposedCategories,
    externalUrl: row.externalUrl,
    supportedDevices: row.supportedDevices,
    controls: row.controls,
    licenseInfo: row.licenseInfo,
    thirdPartySdkDetails: row.thirdPartySdkDetails,
    additionalNotes: row.additionalNotes,
    hasDistributionRights: row.hasDistributionRights,
    acceptedTermsAt: row.acceptedTermsAt.toISOString(),
    acceptedTermsVersion: row.acceptedTermsVersion,
    emailVerifiedAt: row.emailVerifiedAt?.toISOString() ?? null,
    filesFinishedAt: row.filesFinishedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    rejectionReason: row.rejectionReason,
    convertedGameId: row.convertedGameId,
    isPreviewAvailable: previewableFileOf(row, row.files) !== null,
    files: row.files.map(toAdminSubmissionFile),
    reviews: row.reviews.map((review) => ({
      id: review.id,
      kind: review.kind,
      message: review.message,
      isInternal: review.isInternal,
      admin: review.adminUser,
      createdAt: review.createdAt.toISOString(),
    })),
    history: row.statusHistory.map((entry) => ({
      id: entry.id,
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      reason: entry.reason,
      emailKind: entry.emailKind,
      changedBy: entry.changedByAdmin,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}
