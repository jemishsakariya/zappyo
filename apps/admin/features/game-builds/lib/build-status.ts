import type { BuildErrorCode, BuildProcessingStage, BuildStatus } from '@zappyo/validation';

/*
 * What the build screens say about a build's status, stage and failure (kyp/adminpanel/game-management-flow.md
 * Step 3; kyp/backend/game-pipeline.md sections 5 and 14). The worker's own `errorMessage` says what it
 * found; the advice here says what to do about it.
 */

/** A build in one of these statuses changes no more, so nothing polls it. */
export const FINAL_BUILD_STATUSES: ReadonlySet<BuildStatus> = new Set([
  'READY',
  'FAILED',
  'REJECTED',
]);

export function isFinalStatus(status: BuildStatus): boolean {
  return FINAL_BUILD_STATUSES.has(status);
}

/** How often a build being processed is read again. */
export const BUILD_POLL_MS = 2_000;

/** How often the version history is read again while a build on its page is still on its way. */
export const HISTORY_POLL_MS = 5_000;

/** The steps the status panel shows, in order. */
export const BUILD_STEPS = [
  'Uploaded',
  'Queued',
  'Security scan',
  'Processing files',
  'Ready',
] as const;

/**
 * The step a status has reached: its index in `BUILD_STEPS`. A failed or rejected build stops at the step
 * of the stage it was in.
 */
export function stepOf(status: BuildStatus, stage: BuildProcessingStage | null): number {
  switch (status) {
    case 'UPLOADING':
      return 0;
    case 'QUEUED':
      return 1;
    case 'SCANNING':
      return 2;
    case 'PROCESSING':
      return 3;
    case 'READY':
      return 4;
    case 'FAILED':
    case 'REJECTED':
      return stage === null ? 1 : stepOfStage(stage);
  }
}

const SCAN_STAGES: ReadonlySet<BuildProcessingStage> = new Set([
  'DOWNLOAD',
  'ARCHIVE_CHECK',
  'MALWARE_SCAN',
]);

function stepOfStage(stage: BuildProcessingStage): number {
  return SCAN_STAGES.has(stage) ? 2 : 3;
}

/** The current stage in plain words. */
export const STAGE_TEXT: Record<BuildProcessingStage, string> = {
  DOWNLOAD: 'Fetching the upload',
  ARCHIVE_CHECK: 'Checking the archive',
  MALWARE_SCAN: 'Scanning for malware',
  EXTRACT: 'Extracting the files',
  FILE_CHECK: 'Checking the files',
  DETECT: 'Finding the start file and the engine',
  CONFIGURE: 'Suggesting the player settings',
  STORE: 'Storing the files',
  FINALIZE: 'Finishing',
};

/** What a build that is still on its way is doing. */
export function workingText(status: BuildStatus, stage: BuildProcessingStage | null): string {
  if (status === 'UPLOADING') {
    return 'Uploading.';
  }
  if (status === 'QUEUED' || stage === null) {
    return 'Waiting to be processed.';
  }
  if (status === 'SCANNING') {
    return `Checking the files for problems: ${STAGE_TEXT[stage].toLowerCase()}.`;
  }
  return `${STAGE_TEXT[stage]}.`;
}

/** What to do about a failure, in plain words. */
export const FAILURE_ADVICE: Record<BuildErrorCode, string> = {
  INVALID_ARCHIVE:
    'This file is not a valid ZIP archive. Export the game again and upload a new file.',
  ARCHIVE_TOO_LARGE: 'The build is larger than allowed. Make it smaller and upload it again.',
  TOO_MANY_FILES: 'The build has more files than allowed. Remove some and upload it again.',
  ZIP_BOMB_SUSPECTED: 'The archive contains unsafe content.',
  UNSAFE_PATH: 'The archive contains unsafe content.',
  UNSAFE_FILE_TYPE: 'The archive contains unsafe content.',
  MALWARE_DETECTED: 'The security scan flagged a file.',
  SCAN_UNAVAILABLE: 'The security scan could not be completed. Try again in a few minutes.',
  ENTRY_POINT_NOT_FOUND:
    "We could not find the game's start file (for example index.html). If it has another name, set it and try again.",
  UNSUPPORTED_BUILD: 'This is not a build a browser can play. Upload the exported web build.',
  STORAGE_UNAVAILABLE: 'We could not store the files. Try again.',
  CHECKSUM_MISMATCH: 'The upload arrived damaged. Upload the build again.',
  CANCELLED: 'The build was cancelled.',
  PROCESSING_TIMEOUT: 'Processing timed out.',
  PROCESSING_ERROR: 'Something went wrong while processing the build. Try again.',
};

/**
 * Whether trying again can help: the failure came from something that may have passed (the scanner,
 * storage, the time limit, a cancel, an unexpected error) or that the admin can change (the entry point).
 * A file that is wrong needs a new upload instead.
 */
const RETRYABLE: ReadonlySet<BuildErrorCode> = new Set([
  'SCAN_UNAVAILABLE',
  'STORAGE_UNAVAILABLE',
  'PROCESSING_TIMEOUT',
  'PROCESSING_ERROR',
  'CANCELLED',
  'ENTRY_POINT_NOT_FOUND',
]);

/** Whether a build in this status, with this failure, offers Retry. A `REJECTED` build never does. */
export function canRetry(status: BuildStatus, code: BuildErrorCode | null): boolean {
  return status === 'FAILED' && (code === null || RETRYABLE.has(code));
}
