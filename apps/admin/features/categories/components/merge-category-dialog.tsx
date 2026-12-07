'use client';

import { useState, type JSX } from 'react';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { toast } from '@/components/feedback/toast-store';

import { useMergeCategory } from '../api/categories.queries';
import { childCount } from '../lib/category-choices';
import { gamesText } from './category-row';
import { blockedBySubcategories, type CategoryDialogProps } from './delete-category-dialog';
import { ReceivingCategorySelect } from './receiving-category-select';

/**
 * Merges a category into another (kyp/adminpanel/conventions.md section 4): its games move to the chosen
 * category and it is deleted. The dialog says what will move, and the admin types the category's name.
 */
export function MergeCategoryDialog({
  category,
  tree,
  onClose,
  returnFocusTo,
  fallbackFocusTo,
}: CategoryDialogProps): JSX.Element {
  const [targetId, setTargetId] = useState('');
  const merge = useMergeCategory();
  const subcategories = childCount(tree, category.id);
  const target = tree.find((item) => item.id === targetId);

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
      title={`Merge "${category.name}" into another category?`}
      description={
        subcategories > 0
          ? blockedBySubcategories(category.name, subcategories)
          : `Its games move to the category you choose, and "${category.name}" is deleted. This cannot be undone.`
      }
      confirmLabel="Merge categories"
      tone="danger"
      {...(subcategories > 0 ? {} : { typedConfirmation: category.name })}
      confirmDisabled={subcategories > 0 || target === undefined}
      onConfirm={async () => {
        if (target === undefined) {
          return;
        }
        await merge.mutateAsync({ categoryId: category.id, targetCategoryId: target.id });
        toast.success(`${category.name} merged into ${target.name}`);
      }}
    >
      {subcategories === 0 ? (
        <>
          <ReceivingCategorySelect
            label="Merge into"
            tree={tree}
            sourceId={category.id}
            value={targetId}
            onChange={setTargetId}
          />
          {target === undefined ? null : (
            <p className="text-body-sm" aria-live="polite">
              {category.allGamesCount === 0
                ? `"${category.name}" has no games. It is deleted, and "${target.name}" stays as it is.`
                : `${gamesText(category.allGamesCount)} move to "${target.name}" (a game already there is kept once). "${category.name}" is deleted.`}
            </p>
          )}
        </>
      ) : null}
    </ConfirmDialog>
  );
}
