import {
  AdminContactSubmissionListItemSchema,
  AdminContactSubmissionSchema,
  type AdminContactSubmission,
  type AdminContactSubmissionListItem,
  type ListContactSubmissionsQuery,
  type UpdateInboxItemBody,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the admin contact routes (kyp/backend/api-design.md, contact; P6-BE-13). No React here:
 * the hooks that cache them are in contact.queries.ts. Every route needs `contact.manage`.
 */

function messagePath(contactSubmissionId: string): string {
  return `/contact-submissions/${encodeURIComponent(contactSubmissionId)}`;
}

/** `GET /contact-submissions`: a page of messages, filtered by status and priority, searched. */
export function listContactSubmissions(
  params: ListContactSubmissionsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminContactSubmissionListItem>> {
  return apiClient.list('/contact-submissions', AdminContactSubmissionListItemSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /contact-submissions/:id`: the message with its resolution and its events, oldest first. */
export function getContactSubmission(
  contactSubmissionId: string,
  signal?: AbortSignal,
): Promise<AdminContactSubmission> {
  return apiClient.get(messagePath(contactSubmissionId), AdminContactSubmissionSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `PATCH /contact-submissions/:id`: status, priority, resolution or a note, with the loaded `updatedAt`
 * (`409 STALE_UPDATE` otherwise). Answers the whole message.
 */
export function updateContactSubmission(
  contactSubmissionId: string,
  body: UpdateInboxItemBody,
): Promise<AdminContactSubmission> {
  return apiClient.send('PATCH', messagePath(contactSubmissionId), AdminContactSubmissionSchema, {
    body,
  });
}
