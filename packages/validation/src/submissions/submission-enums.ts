/**
 * The submission enums (kyp/backend/database-design.md section 7, decision 0028). They equal the database
 * enums; a test in @zappyo/database compares them with the generated Prisma enums.
 */
import { z } from 'zod';

export const SUBMISSION_FILE_ROLES = ['GAME_ZIP', 'ICON', 'SCREENSHOT'] as const;
export const SubmissionFileRoleSchema = z.enum(SUBMISSION_FILE_ROLES);

/** `UNSAFE`: malware, an unsafe archive or an image that does not decode. */
export const SUBMISSION_SCAN_STATUSES = [
  'PENDING',
  'SCANNING',
  'CLEAN',
  'UNSAFE',
  'FAILED',
] as const;
export const SubmissionScanStatusSchema = z.enum(SUBMISSION_SCAN_STATUSES);

/** The private preview build of a game ZIP. */
export const SUBMISSION_PREVIEW_STATUSES = ['NONE', 'PROCESSING', 'READY', 'FAILED'] as const;
export const SubmissionPreviewStatusSchema = z.enum(SUBMISSION_PREVIEW_STATUSES);

export const SUBMISSION_REVIEW_KINDS = ['NOTE', 'REQUEST_CHANGES', 'APPROVE', 'REJECT'] as const;
export const SubmissionReviewKindSchema = z.enum(SUBMISSION_REVIEW_KINDS);

export const SUBMISSION_TOKEN_PURPOSES = ['EMAIL_VERIFY', 'UPLOAD', 'STATUS'] as const;
export const SubmissionTokenPurposeSchema = z.enum(SUBMISSION_TOKEN_PURPOSES);

/** Why `GET /v1/submissions/config` says closed (decision 0028 section 3). */
export const SUBMISSIONS_CLOSED_REASONS = ['SWITCHED_OFF', 'TERMS_NOT_PUBLISHED'] as const;
export const SubmissionsClosedReasonSchema = z.enum(SUBMISSIONS_CLOSED_REASONS);

/** Icons and screenshots a developer may upload. They are decoded and re-encoded before staff see them. */
export const SUBMISSION_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const SubmissionImageMimeTypeSchema = z.enum(SUBMISSION_IMAGE_MIME_TYPES);

export type SubmissionFileRole = z.infer<typeof SubmissionFileRoleSchema>;
export type SubmissionScanStatus = z.infer<typeof SubmissionScanStatusSchema>;
export type SubmissionPreviewStatus = z.infer<typeof SubmissionPreviewStatusSchema>;
export type SubmissionReviewKind = z.infer<typeof SubmissionReviewKindSchema>;
export type SubmissionTokenPurpose = z.infer<typeof SubmissionTokenPurposeSchema>;
export type SubmissionsClosedReason = z.infer<typeof SubmissionsClosedReasonSchema>;
export type SubmissionImageMimeType = z.infer<typeof SubmissionImageMimeTypeSchema>;
