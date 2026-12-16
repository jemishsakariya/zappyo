import { z } from 'zod';

/** Status values from kyp/glossary.md. They are stored in the database and shown in the admin panel. */

export const GAME_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'SCHEDULED',
  'PUBLISHED',
  'HIDDEN',
  'ARCHIVED',
] as const;
export const GameStatusSchema = z.enum(GAME_STATUSES);
export type GameStatus = z.infer<typeof GameStatusSchema>;

export const BUILD_STATUSES = [
  'UPLOADING',
  'QUEUED',
  'SCANNING',
  'PROCESSING',
  'READY',
  'FAILED',
  'REJECTED',
] as const;
export const BuildStatusSchema = z.enum(BUILD_STATUSES);
export type BuildStatus = z.infer<typeof BuildStatusSchema>;

/**
 * The nine submission statuses (decision 0028 section 1). Their moves are `SUBMISSION_TRANSITIONS`
 * (`submissions/submission-transitions.ts`).
 */
export const SUBMISSION_STATUSES = [
  'PENDING_EMAIL_VERIFICATION',
  'AWAITING_FILES',
  'SCANNING',
  'PENDING_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'CONVERTED_TO_DRAFT',
] as const;
export const SubmissionStatusSchema = z.enum(SUBMISSION_STATUSES);
export type SubmissionStatus = z.infer<typeof SubmissionStatusSchema>;

export const CONTENT_STATUSES = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'UNPUBLISHED'] as const;
export const ContentStatusSchema = z.enum(CONTENT_STATUSES);
export type ContentStatus = z.infer<typeof ContentStatusSchema>;
