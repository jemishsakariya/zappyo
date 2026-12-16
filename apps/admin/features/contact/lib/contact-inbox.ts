import {
  ListContactSubmissionsQuerySchema,
  type ListContactSubmissionsQuery,
} from '@zappyo/validation';
import type { z } from 'zod';

import { InboxListStatusSchema, apiStatusOf } from '@/components/inbox';

/*
 * The contact inbox's URL (P6-AD-06): the list route's query, with a status that opens on the open messages
 * (what the sidebar counts) and can show all of them.
 */

export const ContactInboxQuerySchema = ListContactSubmissionsQuerySchema.extend({
  status: InboxListStatusSchema,
});
export type ContactInboxQuery = z.output<typeof ContactInboxQuerySchema>;

/** The list route's query for the inbox's URL state. */
export function contactListQuery({
  status,
  ...rest
}: ContactInboxQuery): ListContactSubmissionsQuery {
  const apiStatus = apiStatusOf(status);
  return apiStatus === undefined ? rest : { ...rest, status: apiStatus };
}

/** `mailto:` link of "Reply by email": the visitor's address, and the subject as a reply. */
export function replyMailto(email: string, subject: string): string {
  const replySubject = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
  // The `@` stays as it is (RFC 6068); everything else that could end the address is encoded.
  const address = encodeURIComponent(email).replace('%40', '@');
  return `mailto:${address}?subject=${encodeURIComponent(replySubject)}`;
}
