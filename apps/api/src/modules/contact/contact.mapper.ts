/** Turns contact message rows into the admin contracts. */
import type {
  AdminContactSubmission,
  AdminContactSubmissionListItem,
  ContactInquiryType,
} from '@zappyo/validation';

import { toInboxEvent } from '../../common/inbox/index.js';
import type { ContactSubmissionListRow, ContactSubmissionRow } from './contact.repository.js';

/** The inquiry type's current label, or its key when the type was removed from the settings since. */
export function inquiryTypeLabelOf(
  key: string,
  inquiryTypes: readonly ContactInquiryType[],
): string {
  return inquiryTypes.find((type) => type.key === key)?.label ?? key;
}

export function toAdminContactSubmissionListItem(
  row: ContactSubmissionListRow,
  inquiryTypes: readonly ContactInquiryType[],
): AdminContactSubmissionListItem {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    subject: row.subject,
    inquiryType: row.inquiryType,
    inquiryTypeLabel: inquiryTypeLabelOf(row.inquiryType, inquiryTypes),
    status: row.status,
    priority: row.priority,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminContactSubmission(
  row: ContactSubmissionRow,
  inquiryTypes: readonly ContactInquiryType[],
): AdminContactSubmission {
  return {
    ...toAdminContactSubmissionListItem(row, inquiryTypes),
    message: row.message,
    resolution: row.resolution,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    handledBy: row.handledByAdmin,
    userAgent: row.userAgent,
    events: row.events.map(toInboxEvent),
  };
}
