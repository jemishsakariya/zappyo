'use client';

import { errorId, hintId } from '@zappyo/ui';
import { useFormContext, useFormState, type FieldValues, type Path } from 'react-hook-form';

import { fieldId } from './form-helpers';

/** What every field component takes. */
export type BaseFieldProps<Values extends FieldValues> = {
  /** The form value this field edits. */
  name: Path<Values>;
  label: string;
  /** Help under the field; an error replaces it. */
  hint?: string | undefined;
  /** Adds "(required)" to the label (kyp/adminpanel/ui-ux.md section 5). The schema still decides. */
  required?: boolean | undefined;
  /** Shown but not editable, for an admin without the permission to change it (conventions.md section 3). */
  readOnly?: boolean | undefined;
  className?: string | undefined;
};

/** "Title (required)". */
export function labelText(label: string, required: boolean | undefined): string {
  return required === true ? `${label} (required)` : label;
}

/** The id, error and accessibility wiring of one field, shared by every field component. */
export function useField<Values extends FieldValues>(
  name: Path<Values>,
  hint: string | undefined,
): {
  id: string;
  error: string | undefined;
  /** `error` and `hint` for `<Field>`, without `undefined` values. */
  messageProps: { error?: string; hint?: string };
  /** For the input: `aria-invalid` and `aria-describedby`. */
  ariaProps: { 'aria-invalid'?: true; 'aria-describedby'?: string };
} {
  const { control, getFieldState } = useFormContext<Values>();
  const formState = useFormState({ control, name });
  const error = getFieldState(name, formState).error?.message;
  const id = fieldId(name);
  const messageProps: { error?: string; hint?: string } = {};
  const ariaProps: { 'aria-invalid'?: true; 'aria-describedby'?: string } = {};
  if (error !== undefined) {
    messageProps.error = error;
    ariaProps['aria-invalid'] = true;
    ariaProps['aria-describedby'] = errorId(id);
  } else if (hint !== undefined) {
    messageProps.hint = hint;
    ariaProps['aria-describedby'] = hintId(id);
  }
  return { id, error, messageProps, ariaProps };
}
