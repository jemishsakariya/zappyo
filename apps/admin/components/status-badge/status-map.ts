import type {
  AdCampaignStatus,
  AdConnectionStatus,
  AdminUserStatus,
  BuildStatus,
  ContentStatus,
  GameStatus,
  MediaStatus,
  SubmissionStatus,
} from '@zappyo/validation';

/*
 * Every status value the panel shows, with its label and tone (kyp/adminpanel/ui-ux.md section 6). The
 * values come from `@zappyo/validation`; a `Record` over each type makes TypeScript refuse a missing one.
 */

export type StatusTone = 'neutral' | 'info' | 'accent' | 'success' | 'warning' | 'danger' | 'muted';

export type StatusLook = {
  /** Sentence case: "In review". */
  label: string;
  tone: StatusTone;
  /** Work is running: a small spinner before the label. */
  busy?: true;
  /** Filled instead of tinted, for the strongest states (a rejected build). */
  solid?: true;
};

export const GAME_STATUS_LOOKS: Record<GameStatus, StatusLook> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  IN_REVIEW: { label: 'In review', tone: 'info' },
  SCHEDULED: { label: 'Scheduled', tone: 'accent' },
  PUBLISHED: { label: 'Published', tone: 'success' },
  HIDDEN: { label: 'Hidden', tone: 'warning' },
  ARCHIVED: { label: 'Archived', tone: 'muted' },
};

export const BUILD_STATUS_LOOKS: Record<BuildStatus, StatusLook> = {
  UPLOADING: { label: 'Uploading', tone: 'info', busy: true },
  QUEUED: { label: 'Queued', tone: 'neutral' },
  SCANNING: { label: 'Scanning', tone: 'info', busy: true },
  PROCESSING: { label: 'Processing', tone: 'info', busy: true },
  READY: { label: 'Ready', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  REJECTED: { label: 'Rejected', tone: 'danger', solid: true },
};

/**
 * Decision 0028 section 1 adds `AWAITING_FILES` and `EXPIRED` to `SUBMISSION_STATUSES` (backend P6-BE-01).
 * The badge knows them already, so the panel shows them by name the day the API sends them; once
 * `SubmissionStatus` has them, this union adds nothing and can be folded back into it.
 */
type ShownSubmissionStatus = SubmissionStatus | 'AWAITING_FILES' | 'EXPIRED';

export const SUBMISSION_STATUS_LOOKS: Record<ShownSubmissionStatus, StatusLook> = {
  PENDING_EMAIL_VERIFICATION: { label: 'Awaiting email check', tone: 'neutral' },
  AWAITING_FILES: { label: 'Awaiting files', tone: 'neutral' },
  SCANNING: { label: 'Scanning', tone: 'info', busy: true },
  PENDING_REVIEW: { label: 'Needs review', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'accent' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  EXPIRED: { label: 'Expired', tone: 'muted' },
  CONVERTED_TO_DRAFT: { label: 'Converted to draft', tone: 'muted' },
  EXPIRED: { label: 'Expired', tone: 'muted' },
};

export const CONTENT_STATUS_LOOKS: Record<ContentStatus, StatusLook> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SCHEDULED: { label: 'Scheduled', tone: 'accent' },
  PUBLISHED: { label: 'Published', tone: 'success' },
  UNPUBLISHED: { label: 'Unpublished', tone: 'warning' },
};

export const ADMIN_USER_STATUS_LOOKS: Record<AdminUserStatus, StatusLook> = {
  INVITED: { label: 'Invited', tone: 'info' },
  ACTIVE: { label: 'Active', tone: 'success' },
  DISABLED: { label: 'Disabled', tone: 'muted' },
};

export const MEDIA_STATUS_LOOKS: Record<MediaStatus, StatusLook> = {
  PROCESSING: { label: 'Processing', tone: 'info', busy: true },
  READY: { label: 'Ready', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

/** Whether an admin's two-factor sign-in is on (My account, the admin user screens). */
export const TWO_FACTOR_LOOKS: Record<'ON' | 'OFF', StatusLook> = {
  ON: { label: 'On', tone: 'success' },
  OFF: { label: 'Off', tone: 'neutral' },
};

/** Whether a category is shown on the website (the categories tree, P2-AD-05). */
export const VISIBILITY_LOOKS: Record<'VISIBLE' | 'HIDDEN', StatusLook> = {
  VISIBLE: { label: 'Visible', tone: 'success' },
  HIDDEN: { label: 'Hidden', tone: 'warning' },
};

/** Whether an ad provider, placement or unit is switched on (P5-AD-01 to P5-AD-04). */
export const SWITCH_LOOKS: Record<'ON' | 'OFF', StatusLook> = {
  ON: { label: 'On', tone: 'success' },
  OFF: { label: 'Off', tone: 'muted' },
};

/** A campaign's status, calculated from its dates and switch (`campaignStatusAt`, P5-AD-05). */
export const CAMPAIGN_STATUS_LOOKS: Record<AdCampaignStatus, StatusLook> = {
  SCHEDULED: { label: 'Scheduled', tone: 'accent' },
  RUNNING: { label: 'Running', tone: 'success' },
  ENDED: { label: 'Ended', tone: 'muted' },
  OFF: { label: 'Off', tone: 'neutral' },
};

/** What the last check of an ad provider's configuration found (P5-AD-02). */
export const AD_CONNECTION_LOOKS: Record<AdConnectionStatus, StatusLook> = {
  NOT_CHECKED: { label: 'Not checked', tone: 'neutral' },
  OK: { label: 'Checked', tone: 'success' },
  PROBLEM: { label: 'Needs attention', tone: 'danger' },
};

export const STATUS_LOOKS = {
  game: GAME_STATUS_LOOKS,
  build: BUILD_STATUS_LOOKS,
  submission: SUBMISSION_STATUS_LOOKS,
  content: CONTENT_STATUS_LOOKS,
  adminUser: ADMIN_USER_STATUS_LOOKS,
  media: MEDIA_STATUS_LOOKS,
  twoFactor: TWO_FACTOR_LOOKS,
  visibility: VISIBILITY_LOOKS,
  switch: SWITCH_LOOKS,
  campaign: CAMPAIGN_STATUS_LOOKS,
  adConnection: AD_CONNECTION_LOOKS,
} as const;

export type StatusKind = keyof typeof STATUS_LOOKS;

/**
 * The look of a status. A value the panel does not know yet (a newer API) shows as itself, neutral, so
 * nothing breaks and nothing is hidden.
 */
export function statusLook(kind: StatusKind, value: string): StatusLook {
  const looks: Readonly<Partial<Record<string, StatusLook>>> = STATUS_LOOKS[kind];
  const known = Object.hasOwn(looks, value) ? looks[value] : undefined;
  return known ?? { label: value, tone: 'neutral' };
}
