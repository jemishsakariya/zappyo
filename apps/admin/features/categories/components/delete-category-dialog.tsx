'use client';

import type { AdminCategory } from '@zappyo/validation';
import { useState, type JSX, type RefObject } from 'react';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';

import { useDeleteCategory } from '../api/categories.queries';
import { childCount } from '../lib/category-choices';
import { gamesText } from './category-row';
import { ReceivingCategorySelect } from './receiving-category-select';

export type CategoryDialogProps = {
  category: AdminCategory;
  /** The whole tree, as loaded: for the subcategories and the receiving categories. */
  tree: readonly AdminCategory[];
  onClose: () => void;
  /** The row's menu button, which gets focus back when the dialog closes without a change. */
  returnFocusTo: RefObject<HTMLElement | null>;
  /** Where focus goes once the row is gone: the page heading. */
  fallbackFocusTo: RefObject<HTMLElement | null>;
};

/** Why a category with subcategories cannot be deleted or merged yet. */
export function blockedBySubcategories(name: string, subcategories: number): string {
  return subcategories === 1
    ? `"${name}" has 1 subcategory. Move it to another category or delete it first.`
    : `"${name}" has ${String(subcategories)} subcategories. Move them to another category or delete them first.`;
}

/**
 * Deletes a category (kyp/adminpanel/conventions.md section 4). One with games asks which category takes
 * them; one with subcategories says so and cannot be deleted until they are moved or deleted.
 */
export function DeleteCategoryDialog({
  category,
  tree,
  onClose,
  returnFocusTo,
  fallbackFocusTo,
}: CategoryDialogProps): JSX.Element {
  const [targetId, setTargetId] = useState('');
  const remove = useDeleteCategory();
  const subcategories = childCount(tree, category.id);
  const hasGames = category.allGamesCount > 0;
  const target = tree.find((item) => item.id === targetId);

  let description = `"${category.name}" is removed from the panel and the website. This cannot be undone.`;
  if (subcategories > 0) {
    description = blockedBySubcategories(category.name, subcategories);
  } else if (hasGames) {
    description = `"${category.name}" is removed from the panel and the website, and its ${gamesText(
      category.allGamesCount,
    )} move to the category you choose. This cannot be undone.`;
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      returnFocusTo={returnFocusTo}
      fallbackFocusTo={fallbackFocusTo}
      title={`Delete "${category.name}"?`}
      description={description}
      confirmLabel="Delete category"
      tone="danger"
      confirmDisabled={subcategories > 0 || (hasGames && target === undefined)}
      onConfirm={async () => {
        await remove.mutateAsync({
          categoryId: category.id,
          targetCategoryId: hasGames ? (target?.id ?? null) : null,
        });
        toast.success(
          hasGames && target !== undefined
            ? `${category.name} deleted; its games moved to ${target.name}`
            : `${category.name} deleted`,
        );
      }}
    >
      {subcategories === 0 && hasGames ? (
        <ReceivingCategorySelect
          label="Move its games to"
          tree={tree}
          sourceId={category.id}
          value={targetId}
          onChange={setTargetId}
        />
      ) : null}
    </ConfirmDialog>
  );
}
