/**
 * Contracts of the contact routes: `/v1/contact…` and `/v1/admin/contact-submissions…`
 * (kyp/backend/api-design.md, contact; decision 0028 sections 2 and 3). Every text a visitor sends is plain
 * text: the panel and the staff email show it escaped.
 */
import { z } from 'zod';

import { BotCheckTokenSchema } from '../common/bot-check.js';
import { EmailSchema } from '../common/email.js';
import { IdSchema } from '../common/ids.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { sortValues } from '../common/sort.js';
import {
  InboxAdminSchema,
  InboxEventSchema,
  InboxPrioritySchema,
  InboxStatusFilterSchema,
  InboxStatusSchema,
} from '../inbox/inbox.schemas.js';

/** An inquiry type's key, as stored in `contact_submissions.inquiry_type`: `GENERAL`, `COPYRIGHT`, … */
export const CONTACT_INQUIRY_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,39}$/;
export const ContactInquiryKeySchema = z
  .string()
  .regex(CONTACT_INQUIRY_KEY_PATTERN, 'Use capital letters, digits and _ (at most 40).');

/** One choice of the form's inquiry list (the `contact` settings group). */
export const ContactInquiryTypeSchema = z.strictObject({
  key: ContactInquiryKeySchema,
  label: z.string().trim().min(1, 'Must not be empty.').max(60, 'Use at most 60 characters.'),
});

/** `GET /v1/contact/config`: the inquiry types in the order the form lists them. */
export const ContactConfigSchema = z.object({ inquiryTypes: z.array(ContactInquiryTypeSchema) });

/** `POST /v1/contact`, with the `Idempotency-Key` header and a bot-check token. */
export const CreateContactMessageBodySchema = z.strictObject({
  name: z.string().trim().min(1, 'Enter your name.').max(120, 'Use at most 120 characters.'),
  email: EmailSchema,
  subject: z.string().trim().min(1, 'Enter a subject.').max(200, 'Use at most 200 characters.'),
  message: z
    .string()
    .trim()
    .min(10, 'Write at least 10 characters.')
    .max(5_000, 'Use at most 5,000 characters.'),
  /** One of the keys `GET /v1/contact/config` lists; another key is `400`. */
  inquiryType: ContactInquiryKeySchema,
  botCheckToken: BotCheckTokenSchema,
});

/** `201` from `POST /v1/contact`. Nothing about the stored row is returned to the visitor. */
export const ContactMessageSentSchema = z.object({ sent: z.literal(true) });

export const ContactSubmissionParamsSchema = z.object({ contactSubmissionId: IdSchema });

export const CONTACT_SUBMISSION_SORT_FIELDS = ['createdAt', 'updatedAt', 'priority'] as const;

export const ListContactSubmissionsQuerySchema = PaginationQuerySchema.extend({
  status: InboxStatusFilterSchema.optional(),
  inquiryType: ContactInquiryKeySchema.optional(),
  priority: InboxPrioritySchema.optional(),
  /** Part of the name, email or subject. */
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(sortValues(CONTACT_SUBMISSION_SORT_FIELDS)).default('-createdAt'),
});

export const AdminContactSubmissionListItemSchema = z.object({
  id: IdSchema,
  name: z.string(),
  email: z.string(),
  subject: z.string(),
  inquiryType: z.string(),
  /** The inquiry type's current label, or the key when the type was removed from the settings. */
  inquiryTypeLabel: z.string(),
  status: InboxStatusSchema,
  priority: InboxPrioritySchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const AdminContactSubmissionSchema = AdminContactSubmissionListItemSchema.extend({
  message: z.string(),
  resolution: z.string(),
  resolvedAt: z.iso.datetime().nullable(),
  /** The admin who last changed the status. */
  handledBy: InboxAdminSchema.nullable(),
  userAgent: z.string().nullable(),
  /** Notes and changes, oldest first. */
  events: z.array(InboxEventSchema),
});

export type ContactInquiryType = z.infer<typeof ContactInquiryTypeSchema>;
export type ContactConfig = z.infer<typeof ContactConfigSchema>;
export type CreateContactMessageBody = z.infer<typeof CreateContactMessageBodySchema>;
export type ContactMessageSent = z.infer<typeof ContactMessageSentSchema>;
export type ListContactSubmissionsQuery = z.infer<typeof ListContactSubmissionsQuerySchema>;
export type AdminContactSubmissionListItem = z.infer<typeof AdminContactSubmissionListItemSchema>;
export type AdminContactSubmission = z.infer<typeof AdminContactSubmissionSchema>;
