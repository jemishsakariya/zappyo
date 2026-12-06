/**
 * Upload session rules (kyp/backend/game-pipeline.md section 4): how a file is cut into parts, who may
 * upload for which purpose, and when a session can still take parts. Pure functions, tested without
 * storage.
 */
import {
  MULTIPART_MAX_PART_SIZE_BYTES,
  MULTIPART_MAX_PARTS,
  MULTIPART_MIN_PART_SIZE_BYTES,
  type PermissionKey,
  type UploadPurpose,
} from '@zappyo/validation';

/** Parts are this big unless the file is so large that 10,000 of them would not hold it. */
export const DEFAULT_PART_SIZE_BYTES = 16 * 1024 * 1024;
const MIB = 1024 * 1024;

export interface PartPlan {
  /** The size of every part but the last. */
  partSizeBytes: number;
  partCount: number;
}

/** How a file of this size is cut into parts. Parts are whole MiB, 5 to 64 MiB, at most 10,000. */
export function partPlanFor(sizeBytes: number): PartPlan {
  if (!Number.isInteger(sizeBytes) || sizeBytes < 1) {
    throw new RangeError('A file to upload has at least one byte.');
  }
  const needed = Math.ceil(sizeBytes / MULTIPART_MAX_PARTS / MIB) * MIB;
  const partSizeBytes = Math.max(DEFAULT_PART_SIZE_BYTES, MULTIPART_MIN_PART_SIZE_BYTES, needed);
  if (partSizeBytes > MULTIPART_MAX_PART_SIZE_BYTES) {
    throw new RangeError('The file is too large to upload in parts of at most 64 MiB.');
  }
  return { partSizeBytes, partCount: Math.ceil(sizeBytes / partSizeBytes) };
}

/** The permission an upload needs, by purpose; `null` for purposes admins do not upload. */
export function permissionForPurpose(purpose: UploadPurpose): PermissionKey | null {
  switch (purpose) {
    case 'GAME_BUILD':
      return 'builds.upload';
    case 'MEDIA':
      return 'media.manage';
    case 'SUBMISSION_FILE':
      // Developers upload these from their own portal (Phase 6).
      return null;
  }
}

export interface SessionState {
  status: 'OPEN' | 'COMPLETED' | 'ABORTED' | 'EXPIRED';
  expiresAt: Date;
}

/** The status a session really has now: an open session past its expiry is `EXPIRED`. */
export function effectiveStatus(session: SessionState, now: Date): SessionState['status'] {
  return session.status === 'OPEN' && session.expiresAt.getTime() <= now.getTime()
    ? 'EXPIRED'
    : session.status;
}

/** True when the list names every part from 1 to `partCount` exactly once. */
export function isCompletePartList(partNumbers: readonly number[], partCount: number): boolean {
  const unique = new Set(partNumbers);
  return (
    unique.size === partNumbers.length &&
    partNumbers.length === partCount &&
    partNumbers.every((number) => Number.isInteger(number) && number >= 1 && number <= partCount)
  );
}
