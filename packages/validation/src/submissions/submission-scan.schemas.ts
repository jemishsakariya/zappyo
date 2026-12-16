/**
 * What the `scan-submission-file` job stores for one submission file (`submission_files.scan_result`, P6-BE-06,
 * decision 0028 section 5), and the internal routes the worker calls when a scan ends. The worker writes
 * the JSON; the API reads it back for the review screen.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { SubmissionStatusSchema } from '../common/statuses.js';
import {
  BuildErrorCodeSchema,
  BuildProcessingStageSchema,
  DetectionDetailsSchema,
  ScanResultSchema,
} from '../game-builds/game-builds.schemas.js';
import { RuntimeConfigSchema } from '../games/runtime-config.schemas.js';

/** One line of a submission file's scan log. */
export const SubmissionScanLogEntrySchema = z.strictObject({
  stage: BuildProcessingStageSchema.nullable(),
  at: z.iso.datetime(),
  message: z.string().max(1_000),
});

/**
 * `submission_files.scan_result`. `problem` is why the file is `UNSAFE` or `FAILED`, or why a clean game
 * ZIP has no preview (no entry point, not a web build). The checks' findings have the shape of a build's
 * `scan_result`; images have none of the build fields.
 */
export const SubmissionFileScanResultSchema = z.strictObject({
  problem: z
    .strictObject({
      code: BuildErrorCodeSchema,
      message: z.string().max(1_000),
    })
    .nullable(),
  /** Game ZIPs: the malware scan, the file checks and the skipped files. */
  checks: ScanResultSchema.nullable(),
  /** Game ZIPs: what the engine detectors saw. */
  detection: DetectionDetailsSchema.nullable(),
  /** Game ZIPs: the stored preview build. */
  fileCount: z.number().int().min(0).nullable(),
  totalSizeBytes: z.number().int().min(0).nullable(),
  /**
   * Game ZIPs: the runtime configuration the preview plays with (decision 0028 section 5): the defaults
   * with what the build suggests (aspect ratio, memory, `LIFECYCLE` when it loads the SDK). Ads stay off.
   */
  previewRuntimeConfig: RuntimeConfigSchema.nullable(),
  log: z.array(SubmissionScanLogEntrySchema).max(100),
});

// ── Internal routes the worker calls (decision BE-0010) ──────────────────────────────────────────────

/**
 * `POST /internal/submissions/{submissionId}/scan-finished`: after a file's scan, the API moves a
 * `SCANNING` submission whose files are all scanned to `PENDING_REVIEW` or `REJECTED` and emails staff.
 * Calling it again changes nothing.
 */
export function internalSubmissionScanFinishedPath(submissionId: string): string {
  return `/internal/submissions/${IdSchema.parse(submissionId)}/scan-finished`;
}
export const SubmissionScanFinishedSchema = z.object({
  submissionId: IdSchema,
  status: SubmissionStatusSchema,
});

/**
 * `POST /internal/submissions/requeue-stuck-scans`, every 5 minutes: queues `scan-submission-file` again
 * for unscanned files of submissions `SCANNING` for a few minutes, and finishes those whose files are all
 * scanned (a lost job, or a finish call that never arrived).
 */
export const INTERNAL_REQUEUE_STUCK_SUBMISSION_SCANS_PATH =
  '/internal/submissions/requeue-stuck-scans';
export const RequeuedSubmissionScansSchema = z.object({
  /** Files whose scan job was queued again. */
  requeuedFiles: z.array(IdSchema),
  /** Submissions moved on because every file was already scanned. */
  finishedSubmissions: z.array(IdSchema),
});

export type SubmissionScanLogEntry = z.infer<typeof SubmissionScanLogEntrySchema>;
export type SubmissionFileScanResult = z.infer<typeof SubmissionFileScanResultSchema>;
export type SubmissionScanFinished = z.infer<typeof SubmissionScanFinishedSchema>;
export type RequeuedSubmissionScans = z.infer<typeof RequeuedSubmissionScansSchema>;
