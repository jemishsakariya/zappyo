import {
  AdminTagSchema,
  type AdminTag,
  type CreateTagBodySchema,
  type ListTagsQuery,
  type MergeTagBody,
  type UpdateTagBody,
} from '@zappyo/validation';
import type { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the tag routes (kyp/backend/api-design.md, tags). No React here: the hooks that cache
 * them are in tags.queries.ts. Every route needs `tags.manage`.
 */

function tagPath(tagId: string): string {
  return `/tags/${encodeURIComponent(tagId)}`;
}

/** `GET /tags`: a page of tags, searched by name or slug and sorted. */
export function listTags(
  params: ListTagsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminTag>> {
  return apiClient.list('/tags', AdminTagSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /tags/:tagId`: one tag, for its edit dialog opened from a link (`/tags?edit={tagId}`). */
export function getTag(tagId: string, signal?: AbortSignal): Promise<AdminTag> {
  return apiClient.get(tagPath(tagId), AdminTagSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** What a create sends: the fields left out take the schema's defaults on the server. */
export type NewTagBody = z.input<typeof CreateTagBodySchema>;

/** `POST /tags`. A slug another tag uses is `409 SLUG_TAKEN`. */
export function createTag(body: NewTagBody): Promise<AdminTag> {
  return apiClient.send('POST', '/tags', AdminTagSchema, { body });
}

/** `PATCH /tags/:tagId`: changes some fields, with the `updatedAt` that was loaded. */
export function updateTag(tagId: string, body: UpdateTagBody): Promise<AdminTag> {
  return apiClient.send('PATCH', tagPath(tagId), AdminTagSchema, { body });
}

/** `POST /tags/:tagId/merge`: every game keeps the target once, the tag is deleted; returns the target. */
export function mergeTag(tagId: string, body: MergeTagBody): Promise<AdminTag> {
  return apiClient.send('POST', `${tagPath(tagId)}/merge`, AdminTagSchema, { body });
}

/** `DELETE /tags/:tagId`: the tag is taken off every game and deleted. */
export function deleteTag(tagId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', tagPath(tagId));
}
