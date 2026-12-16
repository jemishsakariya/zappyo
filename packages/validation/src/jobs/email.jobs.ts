/**
 * Jobs of the `email` queue (kyp/backend/jobs-and-worker.md section 4).
 *
 * `send-email` is the one job whose payload is not ids only: invite, reset and verification links carry a
 * one-time token that is stored only as a hash, so the link must travel with the job. The tokens are
 * single-use and short-lived (30 minutes for a reset, 24 hours to confirm a player's email, 72 hours for an
 * invite). A submission's status link lasts 180 days (decision 0028 section 5). Staff emails go one job per
 * address, each with its own `dedupeKey`.
 */
import { z } from 'zod';

import { EmailSchema } from '../common/email.js';
import { defineJobSpec, stableJobId } from './job-spec.js';

const MINUTE_MS = 60_000;

const DisplayNameSchema = z.string().min(1).max(100);

const AdminInviteEmailSchema = z.object({
  template: z.literal('admin-invite'),
  variables: z.object({
    displayName: DisplayNameSchema,
    inviteUrl: z.url(),
    expiresAt: z.iso.datetime(),
  }),
});

const AdminPasswordResetEmailSchema = z.object({
  template: z.literal('admin-password-reset'),
  variables: z.object({
    displayName: DisplayNameSchema,
    resetUrl: z.url(),
    expiresAt: z.iso.datetime(),
  }),
});

/** A new player confirms their email (24-hour link, decision BE-0020). */
const PlayerVerifyEmailSchema = z.object({
  template: z.literal('player-verify-email'),
  variables: z.object({
    displayName: DisplayNameSchema,
    verifyUrl: z.url(),
    expiresAt: z.iso.datetime(),
  }),
});

const PlayerPasswordResetEmailSchema = z.object({
  template: z.literal('player-password-reset'),
  variables: z.object({
    displayName: DisplayNameSchema,
    resetUrl: z.url(),
    expiresAt: z.iso.datetime(),
  }),
});

/**
 * Someone tried to register with an email that already has an account. The answer on the website is the
 * same as for a new account; only the owner of the email learns, here, that it was already used.
 */
const PlayerAccountExistsEmailSchema = z.object({
  template: z.literal('player-account-exists'),
  variables: z.object({
    displayName: DisplayNameSchema,
    loginUrl: z.url(),
    forgotPasswordUrl: z.url(),
  }),
});

// ── Phase 6: developer submissions, the inboxes and the email settings (decision 0028 section 6) ──────
// Every value a visitor or developer typed is plain text; the templates escape it.

const PersonNameSchema = z.string().min(1).max(120);
const GameTitleSchema = z.string().min(1).max(120);
const LongTextSchema = z.string().max(5_000);

/** The developer confirms their email (24-hour link). The status link works for 180 days. */
const SubmissionVerifyEmailSchema = z.object({
  template: z.literal('submission-verify-email'),
  variables: z.object({
    contactName: PersonNameSchema,
    gameTitle: GameTitleSchema,
    verifyUrl: z.url(),
    expiresAt: z.iso.datetime(),
    statusUrl: z.url(),
  }),
});

/** Email verified and files finished: the submission is being checked, then reviewed. */
const SubmissionReceivedEmailSchema = z.object({
  template: z.literal('submission-received'),
  variables: z.object({
    contactName: PersonNameSchema,
    gameTitle: GameTitleSchema,
    statusUrl: z.url(),
  }),
});

const SubmissionChangesRequestedEmailSchema = z.object({
  template: z.literal('submission-changes-requested'),
  variables: z.object({
    contactName: PersonNameSchema,
    gameTitle: GameTitleSchema,
    /** The reviewer's request. */
    message: LongTextSchema.min(1),
    statusUrl: z.url(),
  }),
});

const SubmissionApprovedEmailSchema = z.object({
  template: z.literal('submission-approved'),
  variables: z.object({
    contactName: PersonNameSchema,
    gameTitle: GameTitleSchema,
    /** The reviewer's optional note; empty for none. */
    message: LongTextSchema,
    statusUrl: z.url(),
  }),
});

const SubmissionRejectedEmailSchema = z.object({
  template: z.literal('submission-rejected'),
  variables: z.object({
    contactName: PersonNameSchema,
    gameTitle: GameTitleSchema,
    reason: LongTextSchema.min(1),
    statusUrl: z.url(),
  }),
});

/** Staff: a submission passed its scan and waits for review. */
const StaffNewSubmissionEmailSchema = z.object({
  template: z.literal('staff-new-submission'),
  variables: z.object({
    gameTitle: GameTitleSchema,
    developerName: PersonNameSchema,
    gameType: z.string().min(1).max(40),
    reviewUrl: z.url(),
  }),
});

/** Staff: the scan found malware or an unsafe archive and rejected the submission. */
const StaffSubmissionAutoRejectedEmailSchema = z.object({
  template: z.literal('staff-submission-auto-rejected'),
  variables: z.object({
    gameTitle: GameTitleSchema,
    developerName: PersonNameSchema,
    reason: LongTextSchema.min(1),
    reviewUrl: z.url(),
  }),
});

/** Staff: a contact message arrived. Reply-To is the visitor's address. */
const StaffContactReceivedEmailSchema = z.object({
  template: z.literal('staff-contact-received'),
  variables: z.object({
    name: PersonNameSchema,
    email: EmailSchema,
    subject: z.string().min(1).max(200),
    inquiryTypeLabel: z.string().min(1).max(60),
    message: LongTextSchema.min(1),
    inboxUrl: z.url(),
  }),
});

/** Staff: a visitor reported a copyright problem with a published game. */
const StaffCopyrightReportEmailSchema = z.object({
  template: z.literal('staff-copyright-report'),
  variables: z.object({
    gameTitle: z.string().min(1).max(200),
    message: LongTextSchema,
    reporterEmail: EmailSchema.nullable(),
    pageUrl: z.string().max(2_000).nullable(),
    reportUrl: z.url(),
  }),
});

/** Staff: a published external game failed its daily check several days in a row (P2-BE-22). */
const StaffExternalGameFailingEmailSchema = z.object({
  template: z.literal('staff-external-game-failing'),
  variables: z.object({
    gameTitle: z.string().min(1).max(200),
    externalUrl: z.string().max(2_000),
    failureCount: z.number().int().min(1),
    lastFailure: z.string().max(500),
    gameUrl: z.url(),
  }),
});

/** `POST /v1/admin/settings/email/test`: proves the SMTP settings work. */
const EmailSettingsTestEmailSchema = z.object({
  template: z.literal('email-settings-test'),
  variables: z.object({
    sentByName: z.string().min(1).max(100),
    settingsUrl: z.url(),
  }),
});

export const EmailMessageSchema = z.discriminatedUnion('template', [
  AdminInviteEmailSchema,
  AdminPasswordResetEmailSchema,
  PlayerVerifyEmailSchema,
  PlayerPasswordResetEmailSchema,
  PlayerAccountExistsEmailSchema,
  SubmissionVerifyEmailSchema,
  SubmissionReceivedEmailSchema,
  SubmissionChangesRequestedEmailSchema,
  SubmissionApprovedEmailSchema,
  SubmissionRejectedEmailSchema,
  StaffNewSubmissionEmailSchema,
  StaffSubmissionAutoRejectedEmailSchema,
  StaffContactReceivedEmailSchema,
  StaffCopyrightReportEmailSchema,
  StaffExternalGameFailingEmailSchema,
  EmailSettingsTestEmailSchema,
]);

export type EmailMessage = z.infer<typeof EmailMessageSchema>;
export type EmailTemplateName = EmailMessage['template'];

export const SendEmailPayloadSchema = z.intersection(
  EmailMessageSchema,
  z.object({
    to: EmailSchema,
    /** One email per key, for example `admin-invite:{tokenId}`: the same key is never queued twice. */
    dedupeKey: z.string().min(1).max(200),
    /**
     * The sender's display name (settings group `email`, `senderName`); the address stays `EMAIL_FROM`,
     * because Gmail sends only as the account's own address (decision 0028 section 6).
     */
    fromName: z.string().min(1).max(60).optional(),
    /** Where replies go (settings group `email`, `replyToAddress`; the visitor for a contact message). */
    replyTo: EmailSchema.optional(),
  }),
);

export type SendEmailPayload = z.infer<typeof SendEmailPayloadSchema>;

export const SEND_EMAIL = defineJobSpec({
  name: 'send-email',
  queue: 'email',
  payload: SendEmailPayloadSchema,
  attempts: 6,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 2 * MINUTE_MS,
  jobId: ({ dedupeKey }) => stableJobId('send-email', dedupeKey),
});
