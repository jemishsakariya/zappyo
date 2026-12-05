import { ChevronDown } from 'lucide-react';
import type { JSX, SelectHTMLAttributes } from 'react';

import { cn } from '../lib/cn.js';
import { FIELD_CLASSES } from './field-styles.js';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

/**
 * A native `<select>` with the field look: it works with every keyboard, screen reader and phone picker.
 * Pass `<option>` elements as children.
 */
export function Select({ className, ...props }: SelectProps): JSX.Element {
  return (
    <span className="relative block">
      <select className={cn(FIELD_CLASSES, 'h-11 appearance-none pr-10', className)} {...props} />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-mute"
      />
    </span>
  );
}
