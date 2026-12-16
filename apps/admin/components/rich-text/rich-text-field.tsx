'use client';

import dynamic from 'next/dynamic';
import type { JSX } from 'react';
import { useController, useFormContext, type FieldValues } from 'react-hook-form';

import { cn, errorId, hintId } from '@zappyo/ui';

import { labelText, useField, type BaseFieldProps } from '@/components/form/use-field';

import { RichTextEditorSkeleton } from './rich-text-skeleton';

/*
 * A rich-text form field (kyp/adminpanel/conventions.md section 3): a label, the editor, and a hint or an
 * error. TipTap is loaded only when a form shows this field, and only in the browser.
 */

const RichTextEditor = dynamic(
  () => import('./rich-text-editor').then((module) => module.RichTextEditor),
  { ssr: false, loading: () => <RichTextEditorSkeleton /> },
);

type RichTextFieldProps<Values extends FieldValues> = BaseFieldProps<Values> & {
  /** Offer tables (the content type allows them). */
  tables?: boolean | undefined;
  /** Offer links to games and categories chosen by name (blog posts). */
  internalLinks?: boolean | undefined;
};

export function RichTextField<Values extends FieldValues>({
  name,
  label,
  hint,
  required,
  readOnly,
  className,
  tables,
  internalLinks,
}: RichTextFieldProps<Values>): JSX.Element {
  const { control } = useFormContext<Values>();
  const { field } = useController({ control, name });
  const { id, error, messageProps, ariaProps } = useField<Values>(name, hint);
  const labelId = `${id}-label`;
  const value: unknown = field.value;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {/* An editable `div` cannot be a label's target: the editor names itself with aria-labelledby. */}
      <span id={labelId} className="text-body-sm font-semibold text-ink">
        {labelText(label, required)}
      </span>
      <div id={id}>
        <RichTextEditor
          value={typeof value === 'string' ? value : ''}
          onChange={field.onChange}
          onBlur={field.onBlur}
          labelId={labelId}
          label={label}
          ariaDescribedBy={ariaProps['aria-describedby']}
          invalid={error !== undefined}
          required={required}
          readOnly={readOnly}
          tables={tables}
          internalLinks={internalLinks}
        />
      </div>
      {messageProps.error === undefined ? null : (
        <p id={errorId(id)} className="text-meta text-danger">
          {messageProps.error}
        </p>
      )}
      {/* useField gives the hint only while there is no error. */}
      {messageProps.hint !== undefined ? (
        <p id={hintId(id)} className="text-meta text-mute">
          {messageProps.hint}
        </p>
      ) : null}
    </div>
  );
}
