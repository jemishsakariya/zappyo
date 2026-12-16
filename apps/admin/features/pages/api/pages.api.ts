import {
  AdminPageSummarySchema,
  type AdminPageSummary,
  type ListPagesQuery,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the CMS page routes (kyp/backend/api-design.md, pages; P4-BE-06). No React here: the hooks
 * that cache them are in pages.queries.ts. Every route needs `pages.manage`.
 */

export function pagePath(pageId: string): string {
  return `/pages/${encodeURIComponent(pageId)}`;
}

/** `GET /pages`: a page of CMS pages, searched by title or slug, filtered by status. */
export function listPages(
  params: ListPagesQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminPageSummary>> {
  return apiClient.list('/pages', AdminPageSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `DELETE /pages/:id`: the page goes with its revisions, SEO fields and menu links; its slug is free. */
export function deletePage(pageId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', pagePath(pageId));
}
