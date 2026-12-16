import {
  AdminBlogPostSummarySchema,
  type AdminBlogPostSummary,
  type ListBlogPostsQuery,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the blog post routes (kyp/backend/api-design.md, blog; P4-BE-08, P4-BE-09). No React here:
 * the hooks that cache them are in blog-posts.queries.ts. Every route needs `blog.manage`.
 */

export function postPath(postId: string): string {
  return `/blog/posts/${encodeURIComponent(postId)}`;
}

/** `GET /blog/posts`: a page of posts, searched by title or slug, filtered by status, category, author. */
export function listBlogPosts(
  params: ListBlogPostsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminBlogPostSummary>> {
  return apiClient.list('/blog/posts', AdminBlogPostSummarySchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `DELETE /blog/posts/:id`: the post leaves every related list; its slug is free again. */
export function deleteBlogPost(postId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', postPath(postId));
}
