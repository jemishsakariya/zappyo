import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { AdminCategory, UpdateCategoryBody } from '@zappyo/validation';
import { useCallback } from 'react';

import type { TreeMove } from '@/components/sortable';

import {
  type NewCategoryBody,
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  mergeCategory,
  reorderCategories,
  updateCategory,
} from './categories.api';

/** Cache keys of the categories (kyp/adminpanel/conventions.md section 1). */
export const categoryKeys = {
  all: ['categories'] as const,
  tree: () => [...categoryKeys.all, 'tree'] as const,
  detail: (categoryId: string) => [...categoryKeys.all, 'detail', categoryId] as const,
};

/** Every category, flat in tree order. */
export function useCategoryTree(): UseQueryResult<AdminCategory[]> {
  return useQuery({
    queryKey: categoryKeys.tree(),
    queryFn: ({ signal }) => listCategories(signal),
  });
}

/** One category, for its form. */
export function useCategory(categoryId: string): UseQueryResult<AdminCategory> {
  return useQuery({
    queryKey: categoryKeys.detail(categoryId),
    queryFn: ({ signal }) => getCategory(categoryId, signal),
  });
}

/** Reads the latest version of a category, past the cache: after a stale update. */
export function useFetchLatestCategory(): (categoryId: string) => Promise<AdminCategory> {
  const queryClient = useQueryClient();
  return useCallback(
    (categoryId: string) =>
      queryClient.fetchQuery({
        queryKey: categoryKeys.detail(categoryId),
        queryFn: ({ signal }) => getCategory(categoryId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/** Creates a category; the tree loads again, as the new one has a place in it. */
export function useCreateCategory(): UseMutationResult<AdminCategory, Error, NewCategoryBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => createCategory(body),
    onSuccess: async (created) => {
      queryClient.setQueryData(categoryKeys.detail(created.id), created);
      await queryClient.invalidateQueries({ queryKey: categoryKeys.tree() });
    },
  });
}

/** Puts one saved category in the cached tree, in its place. */
function replaceInTree(queryClient: QueryClient, saved: AdminCategory): void {
  queryClient.setQueryData<AdminCategory[]>(categoryKeys.tree(), (tree) =>
    tree?.map((category) => (category.id === saved.id ? saved : category)),
  );
}

/**
 * Changes some fields of one category (the form, or show, hide and feature in the tree). The saved
 * category goes into its cache and the tree; a new parent moves it, so then the tree loads again. On
 * failure the tree loads again: the error may be that someone else changed it (`409 STALE_UPDATE`).
 */
export function useUpdateCategory(): UseMutationResult<
  AdminCategory,
  Error,
  { categoryId: string; body: UpdateCategoryBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ categoryId, body }) => updateCategory(categoryId, body),
    onSuccess: async (saved, { body }) => {
      queryClient.setQueryData(categoryKeys.detail(saved.id), saved);
      if (body.parentId === undefined) {
        replaceInTree(queryClient, saved);
      } else {
        await queryClient.invalidateQueries({ queryKey: categoryKeys.tree() });
      }
    },
    onError: async () => {
      await queryClient.invalidateQueries({ queryKey: categoryKeys.tree() });
    },
  });
}

/**
 * Saves one move of the tree. A move to another parent is two requests: `PATCH` the new parent (with the
 * loaded `updatedAt`), then `PUT` the new parent's order. The tree the `PUT` returns goes into the cache.
 * If either fails, the promise rejects (the tree snaps back) and the tree loads again, because the first
 * request may have saved.
 */
export function useMoveCategory(
  categories: readonly AdminCategory[],
): (move: TreeMove) => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(
    async (move: TreeMove): Promise<void> => {
      try {
        if (move.parentId !== move.fromParentId) {
          const moved = categories.find((category) => category.id === move.id);
          if (moved === undefined) {
            throw new Error('This category is no longer in the list.');
          }
          await updateCategory(move.id, { parentId: move.parentId, updatedAt: moved.updatedAt });
        }
        const tree = await reorderCategories({
          parentId: move.parentId,
          orderedIds: [...move.orderedIds],
        });
        queryClient.setQueryData(categoryKeys.tree(), tree);
      } catch (error) {
        await queryClient.invalidateQueries({ queryKey: categoryKeys.tree() });
        throw error;
      }
    },
    [categories, queryClient],
  );
}

/**
 * Deletes a category, moving its games to `targetCategoryId` when it has some. Afterwards, or after a
 * refusal (someone may have added games or subcategories meanwhile), the tree loads again.
 */
export function useDeleteCategory(): UseMutationResult<
  void,
  Error,
  { categoryId: string; targetCategoryId: string | null }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ categoryId, targetCategoryId }) => deleteCategory(categoryId, targetCategoryId),
    onSuccess: (_nothing, { categoryId }) => {
      queryClient.removeQueries({ queryKey: categoryKeys.detail(categoryId) });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: categoryKeys.tree() });
    },
  });
}

/** Merges a category into another: its games move there and it is deleted. The tree loads again. */
export function useMergeCategory(): UseMutationResult<
  AdminCategory,
  Error,
  { categoryId: string; targetCategoryId: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ categoryId, targetCategoryId }) =>
      mergeCategory(categoryId, { targetCategoryId }),
    onSuccess: (target, { categoryId }) => {
      queryClient.removeQueries({ queryKey: categoryKeys.detail(categoryId) });
      queryClient.setQueryData(categoryKeys.detail(target.id), target);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: categoryKeys.tree() });
    },
  });
}
