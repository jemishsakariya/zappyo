import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AdminCategory, AdminTag } from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import { readCategoryTree, searchTags } from './catalogue';

/** Cache keys of the pickers' reads (kyp/adminpanel/conventions.md section 1). */
export const pickerKeys = {
  all: ['pickers'] as const,
  categoryTree: () => [...pickerKeys.all, 'category-tree'] as const,
  tagSearch: (text: string) => [...pickerKeys.all, 'tag-search', text] as const,
};

/** The category tree, for the category picker. */
export function useCategoryTreeChoices(): UseQueryResult<AdminCategory[]> {
  return useQuery({
    queryKey: pickerKeys.categoryTree(),
    queryFn: ({ signal }) => readCategoryTree(signal),
  });
}

/** The tags matching a search; the last answer stays while the next loads. */
export function useTagSearch(text: string): UseQueryResult<ListResult<AdminTag>> {
  return useQuery({
    queryKey: pickerKeys.tagSearch(text),
    queryFn: ({ signal }) => searchTags(text, signal),
    placeholderData: keepPreviousData,
  });
}
