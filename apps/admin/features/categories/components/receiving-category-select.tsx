'use client';

import type { AdminCategory } from '@zappyo/validation';
import { useId, type JSX } from 'react';

import { Field, Select } from '@zappyo/ui';

import { receivingOptions } from '../lib/category-choices';

type ReceivingCategorySelectProps = {
  label: string;
  tree: readonly AdminCategory[];
  /** The category being deleted or merged: neither it nor its subcategories are offered. */
  sourceId: string;
  /** The chosen category's id, or '' before a choice. */
  value: string;
  onChange: (categoryId: string) => void;
};

/** The category that receives another's games, chosen in the delete and merge dialogs. */
export function ReceivingCategorySelect({
  label,
  tree,
  sourceId,
  value,
  onChange,
}: ReceivingCategorySelectProps): JSX.Element {
  const id = useId();
  return (
    <Field htmlFor={id} label={`${label} (required)`}>
      <Select
        id={id}
        aria-required
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value="">Choose a category</option>
        {receivingOptions(tree, sourceId).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
