import {
  canMoveSubmission,
  type AdminSubmission,
  type AdminSubmissionFile,
  type SubmissionFileRole,
  type SubmissionHistoryEntry,
  type SubmissionStatus,
} from '@zappyo/validation';

import type { ThreadNote } from '@/components/notes-thread';
import type { TimelineEntry } from '@/components/status-timeline';

/*
 * What the review screen (P6-AD-03) and its actions (P6-AD-04, P6-AD-05) work out from a submission:
 * its notes and history in the shapes of the shared thread and timeline, the emails it sent, which
 * actions its status allows (the shared transition table, decision 0028 section 1), and why it has no
 * preview. Plain functions, so the rules are tested without a browser.
 */

/** The longest internal note the API takes (`AddSubmissionNoteBodySchema`). */
export const SUBMISSION_NOTE_LIMIT = 5_000;

/** The `NOTE` reviews, as the notes thread shows them. Decisions are in the history, with their text. */
export function submissionNotesOf(submission: Pick<AdminSubmission, 'reviews'>): ThreadNote[] {
  return submission.reviews
    .filter((review) => review.kind === 'NOTE')
    .map((review) => ({
      id: review.id,
      message: review.message,
      authorName: review.admin.displayName,
      createdAt: review.createdAt,
    }));
}

/** The moves the developer makes (sending, confirming the email, finishing the files), not the system. */
function isDeveloperMove(entry: SubmissionHistoryEntry): boolean {
  return (
    entry.fromStatus === null ||
    entry.toStatus === 'AWAITING_FILES' ||
    (entry.toStatus === 'SCANNING' && entry.changedBy === null)
  );
}

/** Who made a change: the admin, "The developer" for their own steps, `null` (the system) otherwise. */
function actorOf(entry: SubmissionHistoryEntry): string | null {
  if (entry.changedBy !== null) {
    return entry.changedBy.displayName;
  }
  return isDeveloperMove(entry) ? 'The developer' : null;
}

/**
 * The status history, as the timeline shows it. A change request's message and a rejection's reason are
 * the change's reason (the developer read them in their email).
 */
export function submissionTimelineOf(
  submission: Pick<AdminSubmission, 'history'>,
): TimelineEntry[] {
  return submission.history.map((entry) => ({
    id: entry.id,
    createdAt: entry.createdAt,
    actorName: actorOf(entry),
    fromValue: entry.fromStatus,
    toValue: entry.toStatus,
    reason: entry.reason.trim() === '' ? null : entry.reason,
  }));
}

/** The developer emails a status change queues, by template name (`@zappyo/email-templates`). */
const EMAIL_LABELS: Readonly<Record<string, string>> = {
  'submission-verify-email': 'Confirm your email',
  'submission-received': 'Submission received',
  'submission-changes-requested': 'Changes requested',
  'submission-approved': 'Submission approved',
  'submission-rejected': 'Submission rejected',
};

export type SentEmail = { id: string; label: string; createdAt: string };

/** The emails sent to the developer, oldest first. A template the panel does not know shows its name. */
export function emailsSentOf(submission: Pick<AdminSubmission, 'history'>): SentEmail[] {
  const sent: SentEmail[] = [];
  for (const entry of submission.history) {
    if (entry.emailKind !== null) {
      sent.push({
        id: entry.id,
        label: EMAIL_LABELS[entry.emailKind] ?? entry.emailKind,
        createdAt: entry.createdAt,
      });
    }
  }
  return sent;
}

/** A reviewer's decision (P6-AD-04). */
export type DecisionKind = 'REQUEST_CHANGES' | 'APPROVE' | 'REJECT';

/** Where each decision moves the submission. */
export const DECISION_TARGETS: Readonly<Record<DecisionKind, SubmissionStatus>> = {
  REQUEST_CHANGES: 'CHANGES_REQUESTED',
  APPROVE: 'APPROVED',
  REJECT: 'REJECTED',
};

const DECISION_ORDER: readonly DecisionKind[] = ['REQUEST_CHANGES', 'APPROVE', 'REJECT'];

/** What the signed-in admin may do. */
export type ReviewPermissions = { canReview: boolean; canCreateGames: boolean };

/** The actions a submission offers: only the moves the transition table allows from its status. */
export type ReviewActionsOffer = { decisions: DecisionKind[]; canConvert: boolean };

export function reviewActionsFor(
  status: SubmissionStatus,
  { canReview, canCreateGames }: ReviewPermissions,
): ReviewActionsOffer {
  if (!canReview) {
    return { decisions: [], canConvert: false };
  }
  return {
    decisions: DECISION_ORDER.filter((kind) => canMoveSubmission(status, DECISION_TARGETS[kind])),
    canConvert: canCreateGames && canMoveSubmission(status, 'CONVERTED_TO_DRAFT'),
  };
}

/** Common reasons for a rejection, to pick from before writing more (P6-AD-04). */
export const COMMON_REJECT_REASONS: readonly string[] = [
  'The game does not load or stops working soon after it starts.',
  'The game has content we do not publish (for example violence, adult themes or hate).',
  'We could not confirm that you have the right to publish this game.',
  'The game is too close to one already on Zappyo.',
  'The game does not meet our quality bar for controls, sound or graphics.',
];

/** The game ZIP: the file that gives the preview. */
export function gameZipOf(
  submission: Pick<AdminSubmission, 'files'>,
): AdminSubmissionFile | undefined {
  return submission.files.find((file) => file.role === 'GAME_ZIP');
}

/**
 * Why the submission has no private preview, or `null` when it has one (`isPreviewAvailable`: a clean game
 * ZIP with a `READY` preview build). The preview is offered only then.
 */
export function previewProblemOf(
  submission: Pick<AdminSubmission, 'gameType' | 'isPreviewAvailable' | 'files' | 'status'>,
): string | null {
  if (submission.isPreviewAvailable) {
    return null;
  }
  if (submission.gameType === 'EXTERNAL_IFRAME') {
    return 'This game is played from the developer’s own address, so it has no preview build. Open the address below to try it.';
  }
  const zip = gameZipOf(submission);
  if (zip === undefined) {
    return 'No game ZIP was uploaded, so there is nothing to preview.';
  }
  if (zip.scanStatus === 'UNSAFE') {
    return `No preview: the scan refused the game. ${zip.scanResult?.problem?.message ?? ''}`.trim();
  }
  if (zip.scanStatus === 'FAILED') {
    return `No preview: the scan could not finish. ${zip.scanResult?.problem?.message ?? ''}`.trim();
  }
  // The API offers no preview once a submission is finished (decision 0028 section 5).
  if (submission.status === 'CONVERTED_TO_DRAFT') {
    return 'This submission is now a draft game: preview its first version from the game’s Builds tab.';
  }
  if (submission.status === 'REJECTED' || submission.status === 'EXPIRED') {
    return 'A rejected or expired submission is not previewed any more.';
  }
  if (zip.filesDeletedAt !== null) {
    return 'The files of this submission were deleted, so it cannot be previewed.';
  }
  if (zip.scanStatus === 'PENDING' || zip.scanStatus === 'SCANNING') {
    return 'The preview is made once the scan has finished.';
  }
  if (zip.previewStatus === 'FAILED') {
    return `The game is safe but cannot be previewed. ${zip.scanResult?.problem?.message ?? ''}`.trim();
  }
  if (zip.previewStatus === 'PROCESSING') {
    return 'The preview is being prepared.';
  }
  return 'This submission has no preview.';
}

/** The names of the file roles. */
export const FILE_ROLE_LABELS: Readonly<Record<SubmissionFileRole, string>> = {
  GAME_ZIP: 'Game ZIP',
  ICON: 'Icon',
  SCREENSHOT: 'Screenshot',
};

/** Icons first, then the screenshots in their order; only files with a checked image to show. */
export function imagesOf(submission: Pick<AdminSubmission, 'files'>): AdminSubmissionFile[] {
  return submission.files
    .filter((file) => file.role !== 'GAME_ZIP' && file.hasImagePreview)
    .sort((first, second) => {
      if (first.role !== second.role) {
        return first.role === 'ICON' ? -1 : 1;
      }
      return first.sortOrder - second.sortOrder;
    });
}

/** A clean file whose stored copy still exists can be downloaded (the API refuses any other). */
export function isDownloadable(
  file: Pick<AdminSubmissionFile, 'scanStatus' | 'filesDeletedAt'>,
): boolean {
  return file.scanStatus === 'CLEAN' && file.filesDeletedAt === null;
}

/** The text a screen reader and a broken image show for a submitted image. */
export function imageAltOf(file: Pick<AdminSubmissionFile, 'role' | 'sortOrder'>): string {
  return file.role === 'ICON'
    ? 'Submitted icon'
    : `Submitted screenshot ${String(file.sortOrder + 1)}`;
}

/** What converting copies into the new draft game (P6-AD-05; the API's `convert`). */
export function conversionCopiesOf(
  submission: Pick<AdminSubmission, 'gameType' | 'files' | 'thirdPartySdkDetails'>,
): string[] {
  const copies = [
    'The title, a short description, the developer, the devices and the licence details.',
  ];
  if (submission.gameType === 'EXTERNAL_IFRAME') {
    copies.push('The game’s address, as an external game.');
  } else {
    copies.push(
      'The game ZIP, as the game’s first version. It is checked again before it can be played.',
    );
  }
  const images = submission.files.filter(
    (file) => file.role !== 'GAME_ZIP' && isDownloadable(file),
  );
  if (images.length > 0) {
    copies.push(
      images.length === 1
        ? 'The icon or screenshot, into the media library.'
        : `The icon and screenshots (${String(images.length)} images), into the media library.`,
    );
  }
  copies.push(
    submission.thirdPartySdkDetails.trim() === ''
      ? 'Ads on, as the developer declared no ads or SDKs of their own.'
      : 'Ads off, as the developer declared ads or SDKs of their own.',
  );
  return copies;
}
