import type { ComponentProps, JSX } from 'react';

import { cn } from '../lib/cn.js';

/** Every `<input>` prop except `type`, `ref` included. */
export type CheckboxProps = Omit<ComponentProps<'input'>, 'type'> & {
  /** Neither on nor off: some of the things it stands for are chosen. Shown as a dash. */
  indeterminate?: boolean;
};

/** A real checkbox in our look: 18px, filled with the accent and a white tick when it is on. */
export function Checkbox({ className, indeterminate, ref, ...props }: CheckboxProps): JSX.Element {
  // `indeterminate` has no HTML attribute, so it is set on the element. Without it the caller's own ref is
  // passed on untouched (react-hook-form keeps a stable one).
  const inputRef =
    indeterminate === undefined
      ? ref
      : (input: HTMLInputElement | null): void => {
          if (input !== null) {
            input.indeterminate = indeterminate;
          }
          if (typeof ref === 'function') {
            ref(input);
          } else if (ref !== null && ref !== undefined) {
            ref.current = input;
          }
        };
  return (
    <input
      type="checkbox"
      ref={inputRef}
      className={cn('choice-control choice-check', className)}
      {...props}
    />
  );
}
