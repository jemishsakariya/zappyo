import {
  AdminBlogAuthorSchema,
  AdminBlogCategorySchema,
  AdminBlogTagSchema,
  type AdminBlogAuthor,
  type AdminBlogCategory,
  type AdminBlogTag,
  type CreateBlogAuthorBodySchema,
  type CreateBlogCategoryBodySchema,
  type CreateBlogTagBodySchema,
  type ListBlogTaxonomyQuery,
  type UpdateBlogAuthorBody,
  type UpdateBlogCategoryBody,
  type UpdateBlogTagBody,
} from '@zappyo/validation';
import type { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the blog categories, tags and authors (kyp/backend/api-design.md, blog; P4-BE-08). Every
 * route needs `blog.manage`.
 */

function withSignal(signal: AbortSignal | undefined): { signal?: AbortSignal } {
  return signal === undefined ? {} : { signal };
}

/** `GET /blog/categories`: by sort order, then name, with the number of posts. */
export function listBlogCategories(
  params: ListBlogTaxonomyQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminBlogCategory>> {
  return apiClient.list('/blog/categories', AdminBlogCategorySchema, {
    query: params,
    ...withSignal(signal),
  });
}

/** `GET /blog/tags`: by name, with the number of posts. */
export function listBlogTags(
  params: ListBlogTaxonomyQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminBlogTag>> {
  return apiClient.list('/blog/tags', AdminBlogTagSchema, { query: params, ...withSignal(signal) });
}

/** `GET /blog/authors`: by name, with the photo and the number of posts. */
export function listBlogAuthors(
  params: ListBlogTaxonomyQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminBlogAuthor>> {
  return apiClient.list('/blog/authors', AdminBlogAuthorSchema, {
    query: params,
    ...withSignal(signal),
  });
}

/** What a create sends: the fields left out take the schema's defaults on the server. */
export type NewBlogCategoryBody = z.input<typeof CreateBlogCategoryBodySchema>;
export type NewBlogTagBody = z.input<typeof CreateBlogTagBodySchema>;
export type NewBlogAuthorBody = z.input<typeof CreateBlogAuthorBodySchema>;

const categoryPath = (id: string): string => `/blog/categories/${encodeURIComponent(id)}`;
const tagPath = (id: string): string => `/blog/tags/${encodeURIComponent(id)}`;
const authorPath = (id: string): string => `/blog/authors/${encodeURIComponent(id)}`;

/** `POST /blog/categories`. A slug another category uses is `409 SLUG_TAKEN`. */
export function createBlogCategory(body: NewBlogCategoryBody): Promise<AdminBlogCategory> {
  return apiClient.send('POST', '/blog/categories', AdminBlogCategorySchema, { body });
}

/** `PATCH /blog/categories/:id`, with the `updatedAt` loaded. A new slug leaves a redirect. */
export function updateBlogCategory(
  blogCategoryId: string,
  body: UpdateBlogCategoryBody,
): Promise<AdminBlogCategory> {
  return apiClient.send('PATCH', categoryPath(blogCategoryId), AdminBlogCategorySchema, { body });
}

/** `DELETE /blog/categories/:id`: `422 BLOG_CATEGORY_HAS_POSTS` while posts use it. */
export function deleteBlogCategory(blogCategoryId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', categoryPath(blogCategoryId));
}

/** `POST /blog/tags`. A slug another tag uses is `409 SLUG_TAKEN`. */
export function createBlogTag(body: NewBlogTagBody): Promise<AdminBlogTag> {
  return apiClient.send('POST', '/blog/tags', AdminBlogTagSchema, { body });
}

/** `PATCH /blog/tags/:id`, with the `updatedAt` loaded. */
export function updateBlogTag(blogTagId: string, body: UpdateBlogTagBody): Promise<AdminBlogTag> {
  return apiClient.send('PATCH', tagPath(blogTagId), AdminBlogTagSchema, { body });
}

/** `DELETE /blog/tags/:id`: the tag leaves every post. */
export function deleteBlogTag(blogTagId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', tagPath(blogTagId));
}

/** `POST /blog/authors`. A slug another author uses is `409 SLUG_TAKEN`. */
export function createBlogAuthor(body: NewBlogAuthorBody): Promise<AdminBlogAuthor> {
  return apiClient.send('POST', '/blog/authors', AdminBlogAuthorSchema, { body });
}

/** `PATCH /blog/authors/:id`, with the `updatedAt` loaded. */
export function updateBlogAuthor(
  authorId: string,
  body: UpdateBlogAuthorBody,
): Promise<AdminBlogAuthor> {
  return apiClient.send('PATCH', authorPath(authorId), AdminBlogAuthorSchema, { body });
}

/** `DELETE /blog/authors/:id`: `422 BLOG_AUTHOR_HAS_POSTS` while posts name the author. */
export function deleteBlogAuthor(authorId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', authorPath(authorId));
}
