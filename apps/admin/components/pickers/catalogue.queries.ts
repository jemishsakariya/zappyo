import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type {
  AdminCategory,
  AdminCollectionSummary,
  AdminGameListItem,
  AdminTag,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import {
  readCategoryTree,
  readPublishedCollections,
  searchGames,
  searchTags,
  type GameSearch,
} from './catalogue';

/** Cache keys of the pickers' reads (kyp/adminpanel/conventions.md section 1). */
export const pickerKeys = {
  all: ['pickers'] as const,
  categoryTree: () => [...pickerKeys.all, 'category-tree'] as const,
  tagSearch: (text: string) => [...pickerKeys.all, 'tag-search', text] as const,
  gameSearch: (search: GameSearch) => [...pickerKeys.all, 'game-search', search] as const,
  publishedCollections: () => [...pickerKeys.all, 'published-collections'] as const,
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

/** The games matching the game picker's search; the last answer stays while the next loads. */
export function useGameSearch(
  search: GameSearch,
  enabled = true,
): UseQueryResult<ListResult<AdminGameListItem>> {
  return useQuery({
    queryKey: pickerKeys.gameSearch(search),
    queryFn: ({ signal }) => searchGames(search, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** The published collections, for a collection select; not asked for while `enabled` is false. */
export function usePublishedCollections(
  enabled = true,
): UseQueryResult<ListResult<AdminCollectionSummary>> {
  return useQuery({
    queryKey: pickerKeys.publishedCollections(),
    queryFn: ({ signal }) => readPublishedCollections(signal),
    enabled,
  });
}
