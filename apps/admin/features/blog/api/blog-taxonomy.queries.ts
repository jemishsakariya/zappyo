import type {
  AdminBlogAuthor,
  AdminBlogCategory,
  AdminBlogTag,
  ListBlogTaxonomyQuery,
} from '@zappyo/validation';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { ListResult } from '@/services/api-client';

import { listBlogAuthors, listBlogCategories, listBlogTags } from './blog-taxonomy.api';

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

/** The blog categories to choose from. */
export function useBlogCategoryChoices(): UseQueryResult<ListResult<AdminBlogCategory>> {
  return useQuery({
    queryKey: blogTaxonomyKeys.categoryList(CHOICES_QUERY),
    queryFn: ({ signal }) => listBlogCategories(CHOICES_QUERY, signal),
  });
}

/** The blog tags to choose from. */
export function useBlogTagChoices(): UseQueryResult<ListResult<AdminBlogTag>> {
  return useQuery({
    queryKey: blogTaxonomyKeys.tagList(CHOICES_QUERY),
    queryFn: ({ signal }) => listBlogTags(CHOICES_QUERY, signal),
  });
}

/** The authors to choose from. */
export function useBlogAuthorChoices(): UseQueryResult<ListResult<AdminBlogAuthor>> {
  return useQuery({
    queryKey: blogTaxonomyKeys.authorList(CHOICES_QUERY),
    queryFn: ({ signal }) => listBlogAuthors(CHOICES_QUERY, signal),
  });
}
