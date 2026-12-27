'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, type ComponentProps, type JSX } from 'react';

import { cn } from '../lib/cn.js';
import { guardOpenSelectLists } from '../lib/open-select.js';
import { FIELD_CLASSES } from './field-styles.js';

/** Every `<select>` prop, `ref` included. */
export type SelectProps = ComponentProps<'select'>;

/**
 * A `<select>` with the field look, and its list in our look too where the browser allows it (Chrome,
 * Edge, Safari 27; FE-0038). It stays a real select, so keyboards, screen readers and forms work as
 * usual. Pass `<option>` elements as children.
 */
export function Select({ className, ...props }: SelectProps): JSX.Element {
  useEffect(() => guardOpenSelectLists(), []);
  return (
    <span className="relative block">
      <select className={cn(FIELD_CLASSES, 'h-11 select-field pr-10', className)} {...props} />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-mute"
      />
    </span>
  );
}
