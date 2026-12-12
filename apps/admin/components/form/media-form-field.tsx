'use client';

import { MediaAssetSummarySchema, type MediaKind } from '@zappyo/validation';
import type { JSX } from 'react';
import { useController, useFormContext, type FieldValues } from 'react-hook-form';

import type { MinImageSize } from '@/components/pickers/image-size';
import { MediaField } from '@/components/pickers/media-picker';

import type { BaseFieldProps } from './use-field';

type MediaFormFieldProps<Values extends FieldValues> = Omit<BaseFieldProps<Values>, 'required'> & {
  kind?: MediaKind | undefined;
  minSize?: MinImageSize | undefined;
};

/** A form value that is a chosen file, or `null`. Anything else shows as no file. */
const ChosenMediaSchema = MediaAssetSummarySchema.nullable().catch(null);

/**
 * `MediaField` inside an `AppForm`: the value is the chosen file's `MediaAssetSummary` (or `null`), so the
 * form can show it; the save sends its `id`. Choosing or removing a file counts as leaving the field, so a
 * schema error shows at once.
 */
export function MediaFormField<Values extends FieldValues>({
  name,
  label,
  hint,
  readOnly,
  kind,
  minSize,
}: MediaFormFieldProps<Values>): JSX.Element {
  const { control } = useFormContext<Values>();
  const { field, fieldState } = useController({ control, name });
  return (
    <MediaField
      label={label}
      hint={hint}
      kind={kind}
      minSize={minSize}
      readOnly={readOnly}
      error={fieldState.error?.message}
      value={ChosenMediaSchema.parse(field.value)}
      onChange={(asset) => {
        field.onChange(asset);
        field.onBlur();
      }}
    />
  );
}
