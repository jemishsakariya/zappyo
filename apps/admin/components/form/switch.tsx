'use client';

import type { ButtonHTMLAttributes, JSX, Ref } from 'react';

import { cn } from '@zappyo/ui';

type SwitchProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'type' | 'role' | 'aria-checked' | 'onClick' | 'onChange'
> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ref?: Ref<HTMLButtonElement> | undefined;
};

/**
 * An on/off control (kyp/adminpanel/ui-ux.md section 5). Screen readers hear "switch, on" or "switch, off";
 * name it with a label beside it or with `aria-label`.
 */
export function Switch({
  checked,
  onCheckedChange,
  className,
  ref,
  ...props
}: SwitchProps): JSX.Element {
  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        onCheckedChange(!checked);
      }}
      className={cn(
        'relative inline-flex h-6 w-10 shrink-0 items-center rounded-pill transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-acc' : 'bg-mute',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-4.5 rounded-pill bg-bg transition-transform motion-reduce:transition-none',
          checked ? 'translate-x-5' : 'translate-x-0.75',
        )}
      />
    </button>
  );
}
