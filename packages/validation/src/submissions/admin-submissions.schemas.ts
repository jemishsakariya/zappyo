/**
 * Contracts of the admin submission routes, `/v1/admin/submissions…` (kyp/backend/api-design.md,
 * submissions; decision 0028 sections 1, 5, 6 and 9). `submissions.view` reads; `submissions.review`
 * writes; convert also needs `games.create`. Every text the developer sent is plain text.
 */
import { z } from 'zod';

import { CalendarDateSchema } from '../common/formats.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { sortValues } from '../common/sort.js';
import { SubmissionStatusSchema } from '../common/statuses.js';
import { GameTypeSchema } from '../games/game-enums.js';
import { RuntimeConfigSchema } from '../games/runtime-config.schemas.js';
import {
  SubmissionFileRoleSchema,
  SubmissionPreviewStatusSchema,
  SubmissionReviewKindSchema,
  SubmissionScanStatusSchema,
} from './submission-enums.js';
import { SubmissionFileScanResultSchema } from './submission-scan.schemas.js';

/** The worst scan result of a submission's files, for the queue's "scan" column. */
export const SUBMISSION_SCAN_SUMMARIES = [
  'NO_FILES',
  'PENDING',
  'CLEAN',
  'UNSAFE',
  'FAILED',
] as const;
export const SubmissionScanSummarySchema = z.enum(SUBMISSION_SCAN_SUMMARIES);

export const SubmissionAdminSchema = z.object({ id: IdSchema, displayName: z.string() });

export const SubmissionDeveloperSchema = z.object({
  id: IdSchema,
  name: z.string(),
  contactName: z.string(),
  email: z.string(),
  website: z.string().nullable(),
  isEmailVerified: z.boolean(),
});

// ── List ──────────────────────────────────────────────────────────────────────────────────────────────

export const SUBMISSION_SORT_FIELDS = ['createdAt', 'updatedAt', 'gameTitle'] as const;

export const ListSubmissionsQuerySchema = PaginationQuerySchema.extend({
  status: SubmissionStatusSchema.optional(),
  gameType: GameTypeSchema.optional(),
  developerId: IdSchema.optional(),
  /** Part of the game title, the developer's name or the email. */
  q: z.string().trim().min(1).max(100).optional(),
  /** Submitted on or after this day (UTC). */
  from: CalendarDateSchema.optional(),
  /** Submitted on or before this day (UTC). */
  to: CalendarDateSchema.optional(),
  /** Oldest first: the queue serves whoever waited longest. */
  sort: z.enum(sortValues(SUBMISSION_SORT_FIELDS)).default('createdAt'),
});

export const AdminSubmissionListItemSchema = z.object({
  id: IdSchema,
  gameTitle: z.string(),
  gameType: GameTypeSchema,
  status: SubmissionStatusSchema,
  developer: SubmissionDeveloperSchema,
  scanSummary: SubmissionScanSummarySchema,
  /** Set when the same developer sent a game with the same title before. */
  duplicateOfSubmissionId: IdSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

// ── Detail ────────────────────────────────────────────────────────────────────────────────────────────

export const AdminSubmissionFileSchema = z.object({
  id: IdSchema,
  role: SubmissionFileRoleSchema,
  fileName: z.string(),
  sizeBytes: z.number().int().min(0),
  checksumSha256: z.string().nullable(),
  sortOrder: z.number().int().min(0),
  /** Images: what decoding found. */
  mimeType: z.string().nullable(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  scanStatus: SubmissionScanStatusSchema,
  /** The scan's problem, findings and log; `null` until the scan ends. */
  scanResult: SubmissionFileScanResultSchema.nullable(),
  /**
   * Icons and screenshots that passed their scan: `GET …/files/{fileId}/image` serves the re-encoded
   * WebP. Never a storage URL.
   */
  hasImagePreview: z.boolean(),
  /** Game ZIP only. */
  previewStatus: SubmissionPreviewStatusSchema,
  previewEntryPoint: z.string().nullable(),
  previewEngine: GameTypeSchema.nullable(),
  /** Game ZIP only: what the preview plays with (ads off); `null` without a ready preview. */
  previewRuntimeConfig: RuntimeConfigSchema.nullable(),
  /** Set once retention or conversion deleted the files. */
  filesDeletedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const SubmissionReviewEntrySchema = z.object({
  id: IdSchema,
  kind: SubmissionReviewKindSchema,
  message: z.string(),
  /** Notes are internal; a change request or rejection reason was sent to the developer. */
  isInternal: z.boolean(),
  admin: SubmissionAdminSchema,
  createdAt: z.iso.datetime(),
});

export const SubmissionHistoryEntrySchema = z.object({
  id: IdSchema,
  fromStatus: SubmissionStatusSchema.nullable(),
  toStatus: SubmissionStatusSchema,
  reason: z.string(),
  /** The developer email the change queued (a template name), for the "emails sent" list. */
  emailKind: z.string().nullable(),
  /** `null` when the system made the change. */
  changedBy: SubmissionAdminSchema.nullable(),
  createdAt: z.iso.datetime(),
});

export const AdminSubmissionSchema = AdminSubmissionListItemSchema.extend({
  description: z.string(),
  proposedCategories: z.array(z.string()),
  externalUrl: z.string().nullable(),
  supportedDevices: z.array(z.string()),
  controls: z.string(),
  licenseInfo: z.string(),
  thirdPartySdkDetails: z.string(),
  additionalNotes: z.string(),
  hasDistributionRights: z.boolean(),
  acceptedTermsAt: z.iso.datetime(),
  acceptedTermsVersion: z.string(),
  emailVerifiedAt: z.iso.datetime().nullable(),
  filesFinishedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  rejectionReason: z.string().nullable(),
  convertedGameId: IdSchema.nullable(),
  /** Whether `preview-token` can be asked for: a clean game ZIP with a `READY` preview build. */
  isPreviewAvailable: z.boolean(),
  files: z.array(AdminSubmissionFileSchema),
  /** Notes and decisions, oldest first. */
  reviews: z.array(SubmissionReviewEntrySchema),
  /** Status changes, oldest first. */
  history: z.array(SubmissionHistoryEntrySchema),
});

export const SubmissionFileParamsSchema = z.object({ submissionId: IdSchema, fileId: IdSchema });

/** `GET …/files/{fileId}/download`: a five-minute signed URL that downloads the original. Audit logged. */
export const SubmissionFileDownloadSchema = z.object({
  url: z.url(),
  expiresAt: z.iso.datetime(),
});

// ── Notes and decisions ───────────────────────────────────────────────────────────────────────────────

const ReviewMessageSchema = z
  .string()
  .trim()
  .min(1, 'Write a message.')
  .max(5_000, 'Use at most 5,000 characters.');

/** `POST …/notes`: an internal note. */
export const AddSubmissionNoteBodySchema = z.strictObject({ message: ReviewMessageSchema });

/** `POST …/request-changes`: the message is emailed to the developer. */
export const RequestSubmissionChangesBodySchema = z.strictObject({ message: ReviewMessageSchema });

/** `POST …/approve`: an optional message for the developer's email. */
export const ApproveSubmissionBodySchema = z.strictObject({
  message: z.string().trim().max(5_000, 'Use at most 5,000 characters.').default(''),
});

/** `POST …/reject`: the reason is required and emailed to the developer. */
export const RejectSubmissionBodySchema = z.strictObject({
  reason: z.string().trim().min(1, 'Give a reason.').max(2_000, 'Use at most 2,000 characters.'),
});

/** `POST …/email-preview`: the email a decision would send, rendered by `@zappyo/email-templates`. */
export const SubmissionEmailPreviewBodySchema = z.discriminatedUnion('decision', [
  z.strictObject({ decision: z.literal('REQUEST_CHANGES'), message: z.string().max(5_000) }),
  z.strictObject({ decision: z.literal('APPROVE'), message: z.string().max(5_000).default('') }),
  z.strictObject({ decision: z.literal('REJECT'), reason: z.string().max(2_000) }),
]);

export const EmailPreviewSchema = z.object({
  subject: z.string(),
  html: z.string(),
  text: z.string(),
});

/** `POST …/convert`: the new `DRAFT` game and its first build, queued for processing. */
export const ConvertedSubmissionSchema = z.object({
  submissionId: IdSchema,
  status: SubmissionStatusSchema,
  gameId: IdSchema,
  buildId: IdSchema.nullable(),
});

export type SubmissionScanSummary = z.infer<typeof SubmissionScanSummarySchema>;
export type ListSubmissionsQuery = z.infer<typeof ListSubmissionsQuerySchema>;
export type AdminSubmissionListItem = z.infer<typeof AdminSubmissionListItemSchema>;
export type AdminSubmissionFile = z.infer<typeof AdminSubmissionFileSchema>;
export type SubmissionReviewEntry = z.infer<typeof SubmissionReviewEntrySchema>;
export type SubmissionHistoryEntry = z.infer<typeof SubmissionHistoryEntrySchema>;
export type AdminSubmission = z.infer<typeof AdminSubmissionSchema>;
export type SubmissionFileDownload = z.infer<typeof SubmissionFileDownloadSchema>;
export type AddSubmissionNoteBody = z.infer<typeof AddSubmissionNoteBodySchema>;
export type RequestSubmissionChangesBody = z.infer<typeof RequestSubmissionChangesBodySchema>;
export type ApproveSubmissionBody = z.infer<typeof ApproveSubmissionBodySchema>;
export type RejectSubmissionBody = z.infer<typeof RejectSubmissionBodySchema>;
export type SubmissionEmailPreviewBody = z.infer<typeof SubmissionEmailPreviewBodySchema>;
export type EmailPreview = z.infer<typeof EmailPreviewSchema>;
export type ConvertedSubmission = z.infer<typeof ConvertedSubmissionSchema>;
