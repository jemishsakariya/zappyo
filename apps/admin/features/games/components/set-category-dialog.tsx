'use client';

import type { AdminGameListItem } from '@zappyo/validation';
import { useId, useRef, useState, type JSX, type RefObject } from 'react';

import { Button, Field, Select, Skeleton } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { useCategoryTreeChoices } from '@/components/pickers/catalogue.queries';
import { categoryPathOptions } from '@/components/pickers/catalogue';

import { useBulkGames } from '../api/games.queries';
import {
  bulkOutcome,
  setCategoryOutcomeSpec,
  SET_CATEGORY_LABEL,
  type BulkOutcome,
} from '../lib/bulk-actions';
import { gamesText } from '../lib/game-labels';

type SetCategoryDialogProps = {
  /** The games chosen in the table. */
  games: readonly AdminGameListItem[];
  /** Called once the dialog closes: what was done, or `null` when it was cancelled. */
  onFinish: (outcome: BulkOutcome | null) => void;
  /** The Set category button, which gets focus back when the dialog is cancelled. */
  trigger: HTMLElement | null;
  /** Gets focus when the Set category button is not there to take it back. */
  focusAfter: RefObject<HTMLElement | null>;
};

/**
 * Set category for the games chosen in the table (P2-AD-25): one category, by its path, becomes each
 * game's primary category and is added to its categories. Set category stays off until a category is
 * chosen. Each game is handled on its own by the API (`games.edit`); a request that fails as a whole keeps
 * its reason in the dialog.
 */
export function SetCategoryDialog({
  games,
  onFinish,
  trigger,
  focusAfter,
}: SetCategoryDialogProps): JSX.Element {
  const selectId = useId();
  const tree = useCategoryTreeChoices();
  const bulk = useBulkGames();
  const [categoryId, setCategoryId] = useState('');
  const outcome = useRef<BulkOutcome | null>(null);
  const returnFocus = useRef(trigger);
  const options = tree.data === undefined ? [] : categoryPathOptions(tree.data);

  async function setCategory(): Promise<void> {
    const path = options.find((option) => option.value === categoryId)?.label ?? 'the category';
    const results = await bulk.mutateAsync({
      action: 'SET_CATEGORY',
      gameIds: games.map((game) => game.id),
      categoryId,
    });
    outcome.current = bulkOutcome(setCategoryOutcomeSpec(path), games, results);
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onFinish(outcome.current);
        }
      }}
      title={`Set the category of ${gamesText(games.length)}`}
      description="The category becomes each game's primary category and is added to its categories."
      confirmLabel={SET_CATEGORY_LABEL}
      confirmDisabled={categoryId === ''}
      onConfirm={setCategory}
      returnFocusTo={returnFocus}
      fallbackFocusTo={focusAfter}
    >
      <CategoryChoice
        selectId={selectId}
        tree={tree}
        options={options}
        value={categoryId}
        onChange={setCategoryId}
      />
    </ConfirmDialog>
  );
}

type CategoryChoiceProps = {
  selectId: string;
  tree: ReturnType<typeof useCategoryTreeChoices>;
  options: ReadonlyArray<{ value: string; label: string }>;
  value: string;
  onChange: (categoryId: string) => void;
};

/** The category select, once the tree has loaded; a loading shape or Try again before that. */
function CategoryChoice({
  selectId,
  tree,
  options,
  value,
  onChange,
}: CategoryChoiceProps): JSX.Element {
  if (tree.isPending) {
    return (
      <div className="flex flex-col gap-2">
        <p role="status" className="sr-only">
          Loading the categories
        </p>
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  if (tree.isError) {
    return (
      <div role="alert" className="flex items-center gap-3 text-body-sm text-danger">
        The categories could not load.
        <Button size="sm" variant="soft" onClick={() => void tree.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <Field htmlFor={selectId} label="Category">
      <Select
        id={selectId}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value="">{options.length === 0 ? 'No category yet' : 'Choose a category…'}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
