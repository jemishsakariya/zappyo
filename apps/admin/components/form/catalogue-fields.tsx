'use client';

import { CatalogueRefSchema, IdSchema } from '@zappyo/validation';
import type { JSX } from 'react';
import { useController, useFormContext, type FieldValues } from 'react-hook-form';
import { z } from 'zod';

import { CategoryPicker } from '@/components/pickers/category-picker';
import { TagInput } from '@/components/pickers/tag-input';

import { useField, type BaseFieldProps } from './use-field';

/** A form value of chosen categories; anything else shows as none chosen. */
const CategoryChoiceSchema = z
  .object({ ids: z.array(IdSchema), primaryId: IdSchema.nullable() })
  .catch({ ids: [], primaryId: null });

/** A form value of chosen tags; anything else shows as none chosen. */
const ChosenTagsSchema = z.array(CatalogueRefSchema).catch([]);

type CatalogueFieldProps<Values extends FieldValues> = Omit<BaseFieldProps<Values>, 'required'> & {
  /** The most that may be chosen. */
  max: number;
};

/**
 * `CategoryPicker` inside an `AppForm`: the value is `{ ids, primaryId }`. Every change counts as leaving
 * the field, so a schema error shows at once.
 */
export function CategoryField<Values extends FieldValues>({
  name,
  label,
  hint,
  readOnly,
  max,
  known,
}: CatalogueFieldProps<Values> & {
  /** Names of the categories the item had, used until the tree has loaded. */
  known?: readonly z.infer<typeof CatalogueRefSchema>[] | undefined;
}): JSX.Element {
  const { control } = useFormContext<Values>();
  const { field, fieldState } = useController({ control, name });
  const { id } = useField<Values>(name, hint);
  return (
    <CategoryPicker
      id={id}
      label={label}
      hint={hint}
      error={fieldState.error?.message}
      max={max}
      known={known}
      readOnly={readOnly}
      value={CategoryChoiceSchema.parse(field.value)}
      onChange={(choice) => {
        field.onChange(choice);
        field.onBlur();
      }}
    />
  );
}

/** `TagInput` inside an `AppForm`: the value is the chosen tags (`{ id, slug, name }`), in order. */
export function TagField<Values extends FieldValues>({
  name,
  label,
  hint,
  readOnly,
  max,
}: CatalogueFieldProps<Values>): JSX.Element {
  const { control } = useFormContext<Values>();
  const { field, fieldState } = useController({ control, name });
  const { id } = useField<Values>(name, hint);
  return (
    <TagInput
      id={id}
      label={label}
      hint={hint}
      error={fieldState.error?.message}
      max={max}
      readOnly={readOnly}
      value={ChosenTagsSchema.parse(field.value)}
      onChange={(tags) => {
        field.onChange(tags);
        field.onBlur();
      }}
    />
  );
}
