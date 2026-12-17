import type {
  AdminBlogAuthor,
  AdminBlogCategory,
  AdminBlogTag,
  ListBlogTaxonomyQuery,
  UpdateBlogAuthorBody,
  UpdateBlogCategoryBody,
  UpdateBlogTagBody,
} from '@zappyo/validation';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { ListResult } from '@/services/api-client';

import { blogPostKeys } from './blog-posts.queries';
import {
  createBlogAuthor,
  createBlogCategory,
  createBlogTag,
  deleteBlogAuthor,
  deleteBlogCategory,
  deleteBlogTag,
  listBlogAuthors,
  listBlogCategories,
  listBlogTags,
  updateBlogAuthor,
  updateBlogCategory,
  updateBlogTag,
  type NewBlogAuthorBody,
  type NewBlogCategoryBody,
  type NewBlogTagBody,
} from './blog-taxonomy.api';

/** Cache keys of the blog categories, tags and authors (kyp/adminpanel/conventions.md section 1). */
export const blogTaxonomyKeys = {
  categories: ['blog-categories'] as const,
  categoryList: (params: ListBlogTaxonomyQuery) =>
    [...blogTaxonomyKeys.categories, 'list', params] as const,
  tags: ['blog-tags'] as const,
  tagList: (params: ListBlogTaxonomyQuery) => [...blogTaxonomyKeys.tags, 'list', params] as const,
  authors: ['blog-authors'] as const,
  authorList: (params: ListBlogTaxonomyQuery) =>
    [...blogTaxonomyKeys.authors, 'list', params] as const,
};

/** Enough of each list for a filter or a select: a blog has a few dozen of each at most. */
export const CHOICES_QUERY: ListBlogTaxonomyQuery = { page: 1, pageSize: 100 };

/** One page of the blog categories table, or the choices of a select. */
export function useBlogCategories(
  params: ListBlogTaxonomyQuery,
  enabled = true,
): UseQueryResult<ListResult<AdminBlogCategory>> {
  return useQuery({
    queryKey: blogTaxonomyKeys.categoryList(params),
    queryFn: ({ signal }) => listBlogCategories(params, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One page of the blog tags table, or the choices of a select. */
export function useBlogTags(
  params: ListBlogTaxonomyQuery,
  enabled = true,
): UseQueryResult<ListResult<AdminBlogTag>> {
  return useQuery({
    queryKey: blogTaxonomyKeys.tagList(params),
    queryFn: ({ signal }) => listBlogTags(params, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One page of the authors table, or the choices of a select. */
export function useBlogAuthors(
  params: ListBlogTaxonomyQuery,
  enabled = true,
): UseQueryResult<ListResult<AdminBlogAuthor>> {
  return useQuery({
    queryKey: blogTaxonomyKeys.authorList(params),
    queryFn: ({ signal }) => listBlogAuthors(params, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** The blog categories to choose from; not asked for while `enabled` is false. */
export function useBlogCategoryChoices(
  enabled = true,
): UseQueryResult<ListResult<AdminBlogCategory>> {
  return useBlogCategories(CHOICES_QUERY, enabled);
}

/** The blog tags to choose from; not asked for while `enabled` is false. */
export function useBlogTagChoices(enabled = true): UseQueryResult<ListResult<AdminBlogTag>> {
  return useBlogTags(CHOICES_QUERY, enabled);
}

/** The authors to choose from; not asked for while `enabled` is false. */
export function useBlogAuthorChoices(enabled = true): UseQueryResult<ListResult<AdminBlogAuthor>> {
  return useBlogAuthors(CHOICES_QUERY, enabled);
}

/**
 * After a change: the list it belongs to loads again (tables and choices), and the posts too, as they show
 * the names.
 */
async function refresh(queryClient: QueryClient, key: QueryKey): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: key }),
    queryClient.invalidateQueries({ queryKey: blogPostKeys.all }),
  ]);
}

export function useCreateBlogCategory(): UseMutationResult<
  AdminBlogCategory,
  Error,
  NewBlogCategoryBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createBlogCategory(body),
    onSuccess: () => refresh(queryClient, blogTaxonomyKeys.categories),
  });
}

export function useUpdateBlogCategory(): UseMutationResult<
  AdminBlogCategory,
  Error,
  { id: string; body: UpdateBlogCategoryBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }) => updateBlogCategory(id, body),
    onSuccess: () => refresh(queryClient, blogTaxonomyKeys.categories),
  });
}

export function useDeleteBlogCategory(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => deleteBlogCategory(id),
    onSettled: () => refresh(queryClient, blogTaxonomyKeys.categories),
  });
}

export function useCreateBlogTag(): UseMutationResult<AdminBlogTag, Error, NewBlogTagBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createBlogTag(body),
    onSuccess: () => refresh(queryClient, blogTaxonomyKeys.tags),
  });
}

export function useUpdateBlogTag(): UseMutationResult<
  AdminBlogTag,
  Error,
  { id: string; body: UpdateBlogTagBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }) => updateBlogTag(id, body),
    onSuccess: () => refresh(queryClient, blogTaxonomyKeys.tags),
  });
}

export function useDeleteBlogTag(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => deleteBlogTag(id),
    onSettled: () => refresh(queryClient, blogTaxonomyKeys.tags),
  });
}

export function useCreateBlogAuthor(): UseMutationResult<
  AdminBlogAuthor,
  Error,
  NewBlogAuthorBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createBlogAuthor(body),
    onSuccess: () => refresh(queryClient, blogTaxonomyKeys.authors),
  });
}

export function useUpdateBlogAuthor(): UseMutationResult<
  AdminBlogAuthor,
  Error,
  { id: string; body: UpdateBlogAuthorBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }) => updateBlogAuthor(id, body),
    onSuccess: () => refresh(queryClient, blogTaxonomyKeys.authors),
  });
}

export function useDeleteBlogAuthor(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => deleteBlogAuthor(id),
    onSettled: () => refresh(queryClient, blogTaxonomyKeys.authors),
  });
}
