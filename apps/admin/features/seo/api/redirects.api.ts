import {
  AdminRedirectSchema,
  type AdminRedirect,
  type CreateRedirectBody,
  type ListRedirectsQuery,
  type UpdateRedirectBody,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the redirect routes (kyp/backend/api-design.md, seo). No React here: the hooks that cache
 * them are in redirects.queries.ts. Every route needs `redirects.manage`.
 */

function redirectPath(redirectId: string): string {
  return `/redirects/${encodeURIComponent(redirectId)}`;
}

/** `GET /redirects`: newest first, searched by part of either path and filtered by source. */
export function listRedirects(
  params: ListRedirectsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminRedirect>> {
  return apiClient.list('/redirects', AdminRedirectSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `POST /redirects`. A target that redirects on is stored as its final target. `422 REDIRECT_LOOP`,
 * `409 REDIRECT_FROM_LIVE_PAGE` and `409 ALREADY_EXISTS` belong on the form's fields.
 */
export function createRedirect(body: CreateRedirectBody): Promise<AdminRedirect> {
  return apiClient.send('POST', '/redirects', AdminRedirectSchema, { body });
}

/** `PATCH /redirects/:id`: the whole form with the `updatedAt` it loaded. An automatic one becomes manual. */
export function updateRedirect(
  redirectId: string,
  body: UpdateRedirectBody,
): Promise<AdminRedirect> {
  return apiClient.send('PATCH', redirectPath(redirectId), AdminRedirectSchema, { body });
}

/** `DELETE /redirects/:id`. */
export function deleteRedirect(redirectId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', redirectPath(redirectId));
}
