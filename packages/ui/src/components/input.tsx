import type { ComponentProps, JSX } from 'react';

import { cn } from '../lib/cn.js';
import { FIELD_CLASSES } from './field-styles.js';

/** Every `<input>` prop, `ref` included (React 19 passes it as a prop). */
export type InputProps = ComponentProps<'input'>;

/** A one-line text field, 44px high. Set `aria-invalid` to show the error border. */
export function Input({ className, type, ...props }: InputProps): JSX.Element {
  return (
    <input type={type ?? 'text'} className={cn(FIELD_CLASSES, 'h-11', className)} {...props} />
  );
}
