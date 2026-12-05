/**
 * Jobs of the `email` queue (kyp/backend/jobs-and-worker.md section 4).
 *
 * `send-email` is the one job whose payload is not ids only: invite and reset links carry a one-time token
 * that is stored only as a hash, so the link must travel with the job. The tokens are single-use and
 * short-lived (30 minutes for a reset, 72 hours for an invite).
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

export const EmailMessageSchema = z.discriminatedUnion('template', [
  AdminInviteEmailSchema,
  AdminPasswordResetEmailSchema,
]);

export type EmailMessage = z.infer<typeof EmailMessageSchema>;
export type EmailTemplateName = EmailMessage['template'];

export const SendEmailPayloadSchema = z.intersection(
  EmailMessageSchema,
  z.object({
    to: EmailSchema,
    /** One email per key, for example `admin-invite:{tokenId}`: the same key is never queued twice. */
    dedupeKey: z.string().min(1).max(200),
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
