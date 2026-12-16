import {
  AdminFaqGroupSchema,
  type AdminFaqGroup,
  type CreateFaqBodySchema,
  type CreateFaqGroupBodySchema,
  type ListFaqGroupsQuery,
  type UpdateFaqBody,
  type UpdateFaqGroupBody,
} from '@zappyo/validation';
import type { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the FAQ routes (kyp/backend/api-design.md, faqs; P4-BE-10). No React here: the hooks that
 * cache them are in faqs.queries.ts. Every route takes `faqs.manage`; game and category groups also take
 * the owner's edit permission. Each question change answers with the whole group.
 */

const groupPath = (groupId: string): string => `/faq-groups/${encodeURIComponent(groupId)}`;
const faqPath = (faqId: string): string => `/faqs/${encodeURIComponent(faqId)}`;

/** `GET /faq-groups`: groups with every question, by scope, then place. */
export function listFaqGroups(
  params: ListFaqGroupsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminFaqGroup>> {
  return apiClient.list('/faq-groups', AdminFaqGroupSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

export type NewFaqGroupBody = z.input<typeof CreateFaqGroupBodySchema>;
export type NewFaqBody = z.input<typeof CreateFaqBodySchema>;

/** `POST /faq-groups`: a group goes after the other groups of its place. */
export function createFaqGroup(body: NewFaqGroupBody): Promise<AdminFaqGroup> {
  return apiClient.send('POST', '/faq-groups', AdminFaqGroupSchema, { body });
}

/** `PATCH /faq-groups/:id`: title, visibility or place, with the `updatedAt` loaded. */
export function updateFaqGroup(groupId: string, body: UpdateFaqGroupBody): Promise<AdminFaqGroup> {
  return apiClient.send('PATCH', groupPath(groupId), AdminFaqGroupSchema, { body });
}

/** `DELETE /faq-groups/:id`: the group goes with its questions. */
export function deleteFaqGroup(groupId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', groupPath(groupId));
}

/** `POST /faq-groups/:id/faqs`: a question at the end. `422 FAQ_GROUP_FULL` past 100. */
export function createFaq(groupId: string, body: NewFaqBody): Promise<AdminFaqGroup> {
  return apiClient.send('POST', `${groupPath(groupId)}/faqs`, AdminFaqGroupSchema, { body });
}

/** `PATCH /faqs/:id`: question, answer or visibility, with the question's `updatedAt`. */
export function updateFaq(faqId: string, body: UpdateFaqBody): Promise<AdminFaqGroup> {
  return apiClient.send('PATCH', faqPath(faqId), AdminFaqGroupSchema, { body });
}

/** `PUT /faq-groups/:id/faqs/order`: every question of the group, once, in the new order. */
export function reorderFaqs(groupId: string, faqIds: string[]): Promise<AdminFaqGroup> {
  return apiClient.send('PUT', `${groupPath(groupId)}/faqs/order`, AdminFaqGroupSchema, {
    body: { faqIds },
  });
}

/** `DELETE /faqs/:id`. */
export function deleteFaq(faqId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', faqPath(faqId));
}
