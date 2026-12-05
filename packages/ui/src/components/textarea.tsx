import type { ComponentProps, JSX } from 'react';

import { cn } from '../lib/cn.js';
import { FIELD_CLASSES } from './field-styles.js';

/** Every `<textarea>` prop, `ref` included. */
export type TextareaProps = ComponentProps<'textarea'>;

/** A multi-line text field. Set `aria-invalid` to show the error border. */
export function Textarea({ className, rows, ...props }: TextareaProps): JSX.Element {
  return (
    <textarea
      rows={rows ?? 4}
      className={cn(FIELD_CLASSES, 'min-h-24 py-3', className)}
      {...props}
    />
  );
}
