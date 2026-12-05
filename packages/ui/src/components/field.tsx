import type { JSX, ReactNode } from 'react';

import { cn } from '../lib/cn.js';

export type FieldProps = {
  /** The id of the input inside, so the label points at it. */
  htmlFor: string;
  label: string;
  /** Help under the field. Hidden while there is an error. */
  hint?: string | undefined;
  /** The error message. The input should also get `aria-invalid` and `aria-describedby={errorId(htmlFor)}`. */
  error?: string | undefined;
  children: ReactNode;
  className?: string | undefined;
};

/** The id of the error message of the field whose input has this id. */
export function errorId(inputId: string): string {
  return `${inputId}-error`;
}

/** The id of the hint of the field whose input has this id. */
export function hintId(inputId: string): string {
  return `${inputId}-hint`;
}

/** A label above a form control, and a hint or an error message below it. */
export function Field({
  htmlFor,
  label,
  hint,
  error,
  children,
  className,
}: FieldProps): JSX.Element {
  let message: ReactNode = null;
  if (error !== undefined) {
    message = (
      <p id={errorId(htmlFor)} className="text-meta text-danger">
        {error}
      </p>
    );
  } else if (hint !== undefined) {
    message = (
      <p id={hintId(htmlFor)} className="text-meta text-mute">
        {hint}
      </p>
    );
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-body-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {message}
    </div>
  );
}
