'use client';

import type { CatalogueRef } from '@zappyo/validation';
import { useId, useRef, useState, type JSX } from 'react';

import { Button, Select, Skeleton } from '@zappyo/ui';

import { FieldMessage, messageIdOf } from '@/components/form/field-message';

import { categoryPathOptions } from './catalogue';
import { useCategoryTreeChoices } from './catalogue.queries';

/** The categories chosen for an item, and the one of them that is primary (`null` only when none). */
export type CategoryChoice = { ids: string[]; primaryId: string | null };

/** Adds a category; the first one chosen becomes primary. */
export function withCategory(choice: CategoryChoice, categoryId: string): CategoryChoice {
  if (choice.ids.includes(categoryId)) {
    return choice;
  }
  return { ids: [...choice.ids, categoryId], primaryId: choice.primaryId ?? categoryId };
}

/** Removes a category; when it was primary, the first one left becomes primary. */
export function withoutCategory(choice: CategoryChoice, categoryId: string): CategoryChoice {
  const ids = choice.ids.filter((id) => id !== categoryId);
  const primaryId = choice.primaryId === categoryId ? (ids[0] ?? null) : choice.primaryId;
  return { ids, primaryId };
}

type CategoryPickerProps = {
  /** The id of the group, for focus on an error. */
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  value: CategoryChoice;
  onChange: (value: CategoryChoice) => void;
  onBlur?: (() => void) | undefined;
  /** The most categories that may be chosen. */
  max: number;
  /** Names of the chosen categories as the item gave them, used until the tree has loaded. */
  known?: readonly CatalogueRef[] | undefined;
  /** Shown, not changeable. */
  readOnly?: boolean | undefined;
};

/**
 * Chooses categories and the primary one among them (kyp/adminpanel/screens.md, the game Basic tab): the
 * chosen categories by their path, a radio for the primary one and Remove beside each, and a select that
 * adds another. Exactly one is primary whenever any is chosen.
 */
export function CategoryPicker({
  id,
  label,
  hint,
  error,
  value,
  onChange,
  onBlur,
  max,
  known = [],
  readOnly = false,
}: CategoryPickerProps): JSX.Element {
  const groupName = useId();
  const tree = useCategoryTreeChoices();
  const options = tree.data === undefined ? [] : categoryPathOptions(tree.data);
  const pathOf = (categoryId: string): string =>
    options.find((option) => option.value === categoryId)?.label ??
    known.find((category) => category.id === categoryId)?.name ??
    'A category that no longer exists';
  const isFull = value.ids.length >= max;

  return (
    <fieldset
      id={id}
      tabIndex={-1}
      aria-describedby={messageIdOf(id, hint, error)}
      aria-invalid={error === undefined ? undefined : true}
      className="flex flex-col gap-3 outline-none"
    >
      <legend className="mb-1.5 text-body-sm font-semibold text-ink">{label}</legend>
      {value.ids.length === 0 ? (
        <p className="text-body-sm text-mute">No category chosen yet.</p>
      ) : (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-meta text-mute">Primary category</legend>
          {value.ids.map((categoryId) => {
            const path = pathOf(categoryId);
            return (
              <div
                key={categoryId}
                className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-line px-3"
              >
                <label className="flex min-w-0 items-center gap-3 text-body-sm">
                  <input
                    type="radio"
                    name={groupName}
                    className="size-4 shrink-0 accent-acc disabled:cursor-not-allowed"
                    checked={value.primaryId === categoryId}
                    disabled={readOnly}
                    onBlur={onBlur}
                    onChange={() => {
                      onChange({ ids: value.ids, primaryId: categoryId });
                    }}
                  />
                  <span className="truncate">{path}</span>
                </label>
                {readOnly ? null : (
                  <Button
                    size="sm"
                    variant="soft"
                    aria-label={`Remove ${path}`}
                    onClick={() => {
                      onChange(withoutCategory(value, categoryId));
                    }}
                  >
                    Remove
                  </Button>
                )}
              </div>
            );
          })}
        </fieldset>
      )}
      {readOnly ? null : (
        <AddCategory
          tree={tree}
          options={options.filter((option) => !value.ids.includes(option.value))}
          isFull={isFull}
          max={max}
          onAdd={(categoryId) => {
            onChange(withCategory(value, categoryId));
          }}
        />
      )}
      <FieldMessage id={id} error={error} hint={hint} />
    </fieldset>
  );
}

type AddCategoryProps = {
  tree: ReturnType<typeof useCategoryTreeChoices>;
  options: Array<{ value: string; label: string }>;
  isFull: boolean;
  max: number;
  onAdd: (categoryId: string) => void;
};

/** The first line of the add select: what to do, or why nothing can be added. */
function addPrompt(isFull: boolean, choices: number, max: number): string {
  if (isFull) {
    return `At most ${String(max)} categories`;
  }
  return choices === 0 ? 'No other category' : 'Choose a category…';
}

/**
 * The select and button that add a category, once the tree has loaded. The select only chooses; Add
 * category adds the chosen one. A select that added on every change would add each category a keyboard
 * user's arrow or typed letter passes on the way to the one they want (WCAG 3.2.2, found by P8-AD-03).
 */
function AddCategory({ tree, options, isFull, max, onAdd }: AddCategoryProps): JSX.Element {
  const selectId = useId();
  const [choice, setChoice] = useState('');
  const select = useRef<HTMLSelectElement>(null);
  const isOffered = options.some((option) => option.value === choice);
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
  const isDisabled = isFull || options.length === 0;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={selectId} className="text-body-sm font-semibold text-ink">
        Add a category
      </label>
      <div className="flex items-center gap-2">
        <Select
          ref={select}
          id={selectId}
          value={isOffered ? choice : ''}
          disabled={isDisabled}
          onChange={(event) => {
            setChoice(event.target.value);
          }}
        >
          <option value="">{addPrompt(isFull, options.length, max)}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <Button
          type="button"
          variant="soft"
          disabled={isDisabled || !isOffered}
          onClick={() => {
            onAdd(choice);
            setChoice('');
            // The button is off until the next choice: focus goes back to the select.
            select.current?.focus();
          }}
        >
          Add category
        </Button>
      </div>
    </div>
  );
}
