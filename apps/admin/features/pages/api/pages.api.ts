import {
  AdminPageSchema,
  AdminPageSummarySchema,
  ContentPreviewTokenSchema,
  PageRevisionSchema,
  PageRevisionSummarySchema,
  type AdminPage,
  type AdminPageSummary,
  type ContentPreviewToken,
  type CreatePageBodySchema,
  type ListPageRevisionsQuery,
  type ListPagesQuery,
  type PageActionBody,
  type PageRevision,
  type PageRevisionSummary,
  type PublishPageBodySchema,
  type SchedulePageBodySchema,
  type UpdatePageBody,
} from '@zappyo/validation';
import type { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the CMS page routes (kyp/backend/api-design.md, pages; P4-BE-06, P4-BE-07, P4-BE-09). No
 * React here: the hooks that cache them are in pages.queries.ts. Every route needs `pages.manage`.
 */

export function pagePath(pageId: string): string {
  return `/pages/${encodeURIComponent(pageId)}`;
}

/**
 * `GET /pages`: a page of CMS pages, searched by title or slug, filtered by status; with `deleted: 'only'`
 * the pages in the bin instead (P8-BE-15).
 */
export function listPages(
  params: ListPagesQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminPageSummary>> {
  return apiClient.list('/pages', AdminPageSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /pages/:id`: one page with its content and the number of its latest revision. */
export function getPage(pageId: string, signal?: AbortSignal): Promise<AdminPage> {
  return apiClient.get(pagePath(pageId), AdminPageSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** What a create sends: the fields left out take the schema's defaults on the server. */
export type NewPageBody = z.input<typeof CreatePageBodySchema>;

/** `POST /pages`: a new draft. A slug another page uses is `409 SLUG_TAKEN`. */
export function createPage(body: NewPageBody): Promise<AdminPage> {
  return apiClient.send('POST', '/pages', AdminPageSchema, { body });
}

/** `PATCH /pages/:id`: changes some fields, with the `updatedAt` that was loaded. Saves a revision. */
export function updatePage(pageId: string, body: UpdatePageBody): Promise<AdminPage> {
  return apiClient.send('PATCH', pagePath(pageId), AdminPageSchema, { body });
}

export type PublishPageRequest = z.input<typeof PublishPageBodySchema>;
export type SchedulePageRequest = z.input<typeof SchedulePageBodySchema>;

/** `POST /pages/:id/publish`. A page marked for legal review needs `confirmLegalReviewPending`. */
export function publishPage(pageId: string, body: PublishPageRequest): Promise<AdminPage> {
  return apiClient.send('POST', `${pagePath(pageId)}/publish`, AdminPageSchema, { body });
}

/** `POST /pages/:id/schedule`: publish at `publishAt`, in the future. */
export function schedulePage(pageId: string, body: SchedulePageRequest): Promise<AdminPage> {
  return apiClient.send('POST', `${pagePath(pageId)}/schedule`, AdminPageSchema, { body });
}

/** `POST /pages/:id/unpublish`: a published or scheduled page leaves the website. */
export function unpublishPage(pageId: string, body: PageActionBody): Promise<AdminPage> {
  return apiClient.send('POST', `${pagePath(pageId)}/unpublish`, AdminPageSchema, { body });
}

/** `POST /pages/:id/preview-token`: a token for the website's preview of the page, valid 15 minutes. */
export function createPagePreviewToken(pageId: string): Promise<ContentPreviewToken> {
  return apiClient.send('POST', `${pagePath(pageId)}/preview-token`, ContentPreviewTokenSchema);
}

/** `GET /pages/:id/revisions`: the saved versions, newest first. */
export function listPageRevisions(
  pageId: string,
  params: ListPageRevisionsQuery,
  signal?: AbortSignal,
): Promise<ListResult<PageRevisionSummary>> {
  return apiClient.list(`${pagePath(pageId)}/revisions`, PageRevisionSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /pages/:id/revisions/:revisionId`: one saved version with its content. */
export function getPageRevision(
  pageId: string,
  revisionId: string,
  signal?: AbortSignal,
): Promise<PageRevision> {
  return apiClient.get(
    `${pagePath(pageId)}/revisions/${encodeURIComponent(revisionId)}`,
    PageRevisionSchema,
    { ...(signal === undefined ? {} : { signal }) },
  );
}

/** `POST /pages/:id/revisions/:revisionId/restore`: the revision becomes the page, as a new revision. */
export function restorePageRevision(
  pageId: string,
  revisionId: string,
  body: PageActionBody,
): Promise<AdminPage> {
  return apiClient.send(
    'POST',
    `${pagePath(pageId)}/revisions/${encodeURIComponent(revisionId)}/restore`,
    AdminPageSchema,
    { body },
  );
}

/**
 * `DELETE /pages/:id`: the page moves to the bin with its revisions and SEO fields; the menus stop linking
 * to it and its slug is free.
 */
export function deletePage(pageId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', pagePath(pageId));
}

/** `POST /pages/:id/restore`: the page leaves the bin as a draft. A slug now taken is `409 SLUG_TAKEN`. */
export function restorePage(pageId: string): Promise<AdminPage> {
  return apiClient.send('POST', `${pagePath(pageId)}/restore`, AdminPageSchema);
}
