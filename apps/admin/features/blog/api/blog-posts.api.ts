import {
  AdminBlogPostSchema,
  AdminBlogPostSummarySchema,
  ContentPreviewTokenSchema,
  ContentRevisionSchema,
  ContentRevisionSummarySchema,
  type AdminBlogPost,
  type AdminBlogPostSummary,
  type ContentActionBody,
  type ContentPreviewToken,
  type ContentRevision,
  type ContentRevisionSummary,
  type CreateBlogPostBodySchema,
  type ListBlogPostsQuery,
  type ListContentRevisionsQuery,
  type ScheduleContentBody,
  type UpdateBlogPostBody,
} from '@zappyo/validation';
import type { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the blog post routes (kyp/backend/api-design.md, blog; P4-BE-08, P4-BE-09). No React here:
 * the hooks that cache them are in blog-posts.queries.ts. Every route needs `blog.manage`.
 */

export function postPath(postId: string): string {
  return `/blog/posts/${encodeURIComponent(postId)}`;
}

/**
 * `GET /blog/posts`: a page of posts, searched by title or slug, filtered by status, category, author; with
 * `deleted: 'only'` the posts in the bin instead (P8-BE-15).
 */
export function listBlogPosts(
  params: ListBlogPostsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminBlogPostSummary>> {
  return apiClient.list('/blog/posts', AdminBlogPostSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /blog/posts/:id`: one post with its content, tags, related posts and latest revision number. */
export function getBlogPost(postId: string, signal?: AbortSignal): Promise<AdminBlogPost> {
  return apiClient.get(postPath(postId), AdminBlogPostSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** What a create sends: the fields left out take the schema's defaults on the server. */
export type NewBlogPostBody = z.input<typeof CreateBlogPostBodySchema>;

/** `POST /blog/posts`: a new draft. A slug another post uses is `409 SLUG_TAKEN`. */
export function createBlogPost(body: NewBlogPostBody): Promise<AdminBlogPost> {
  return apiClient.send('POST', '/blog/posts', AdminBlogPostSchema, { body });
}

/** `PATCH /blog/posts/:id`: changes some fields, with the `updatedAt` that was loaded. Saves a revision. */
export function updateBlogPost(postId: string, body: UpdateBlogPostBody): Promise<AdminBlogPost> {
  return apiClient.send('PATCH', postPath(postId), AdminBlogPostSchema, { body });
}

/** `POST /blog/posts/:id/publish`. */
export function publishBlogPost(postId: string, body: ContentActionBody): Promise<AdminBlogPost> {
  return apiClient.send('POST', `${postPath(postId)}/publish`, AdminBlogPostSchema, { body });
}

/** `POST /blog/posts/:id/schedule`: publish at `publishAt`, in the future. */
export function scheduleBlogPost(
  postId: string,
  body: ScheduleContentBody,
): Promise<AdminBlogPost> {
  return apiClient.send('POST', `${postPath(postId)}/schedule`, AdminBlogPostSchema, { body });
}

/** `POST /blog/posts/:id/unpublish`: a published or scheduled post leaves the website. */
export function unpublishBlogPost(postId: string, body: ContentActionBody): Promise<AdminBlogPost> {
  return apiClient.send('POST', `${postPath(postId)}/unpublish`, AdminBlogPostSchema, { body });
}

/** `POST /blog/posts/:id/preview-token`: a token for the website's preview of the post, 15 minutes. */
export function createBlogPostPreviewToken(postId: string): Promise<ContentPreviewToken> {
  return apiClient.send('POST', `${postPath(postId)}/preview-token`, ContentPreviewTokenSchema);
}

/** `GET /blog/posts/:id/revisions`: the saved versions, newest first. */
export function listBlogPostRevisions(
  postId: string,
  params: ListContentRevisionsQuery,
  signal?: AbortSignal,
): Promise<ListResult<ContentRevisionSummary>> {
  return apiClient.list(`${postPath(postId)}/revisions`, ContentRevisionSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /blog/posts/:id/revisions/:revisionId`: one saved version with its content. */
export function getBlogPostRevision(
  postId: string,
  revisionId: string,
  signal?: AbortSignal,
): Promise<ContentRevision> {
  return apiClient.get(
    `${postPath(postId)}/revisions/${encodeURIComponent(revisionId)}`,
    ContentRevisionSchema,
    { ...(signal === undefined ? {} : { signal }) },
  );
}

/** `POST /blog/posts/:id/revisions/:revisionId/restore`: the revision becomes the post, as a new one. */
export function restoreBlogPostRevision(
  postId: string,
  revisionId: string,
  body: ContentActionBody,
): Promise<AdminBlogPost> {
  return apiClient.send(
    'POST',
    `${postPath(postId)}/revisions/${encodeURIComponent(revisionId)}/restore`,
    AdminBlogPostSchema,
    { body },
  );
}

/**
 * `DELETE /blog/posts/:id`: the post moves to the bin with its revisions, SEO fields, tags and related list;
 * it leaves every other post's related list, and its slug is free again.
 */
export function deleteBlogPost(postId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', postPath(postId));
}

/** `POST /blog/posts/:id/restore`: the post leaves the bin as a draft. A slug now taken is `409 SLUG_TAKEN`. */
export function restoreBlogPost(postId: string): Promise<AdminBlogPost> {
  return apiClient.send('POST', `${postPath(postId)}/restore`, AdminBlogPostSchema);
}
