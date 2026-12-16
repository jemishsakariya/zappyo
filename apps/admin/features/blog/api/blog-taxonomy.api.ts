import {
  AdminBlogAuthorSchema,
  AdminBlogCategorySchema,
  AdminBlogTagSchema,
  type AdminBlogAuthor,
  type AdminBlogCategory,
  type AdminBlogTag,
  type ListBlogTaxonomyQuery,
} from '@zappyo/validation';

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
