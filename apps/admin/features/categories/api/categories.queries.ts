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

import { listCategories, reorderCategories, updateCategory } from './categories.api';

/** Cache keys of the categories (kyp/adminpanel/conventions.md section 1). */
export const categoryKeys = {
  all: ['categories'] as const,
  tree: () => [...categoryKeys.all, 'tree'] as const,
};

/** Every category, flat in tree order. */
export function useCategoryTree(): UseQueryResult<AdminCategory[]> {
  return useQuery({
    queryKey: categoryKeys.tree(),
    queryFn: ({ signal }) => listCategories(signal),
  });
}

/** Puts one saved category in the cached tree, in its place. */
function replaceInTree(queryClient: QueryClient, saved: AdminCategory): void {
  queryClient.setQueryData<AdminCategory[]>(categoryKeys.tree(), (tree) =>
    tree?.map((category) => (category.id === saved.id ? saved : category)),
  );
}

/**
 * Changes some fields of one category (show or hide, feature). The saved category goes into the tree. On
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
    onSuccess: (saved) => {
      replaceInTree(queryClient, saved);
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
