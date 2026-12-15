import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ButtonHTMLAttributes, JSX } from 'react';

import { cn } from '../lib/cn.js';

/**
 * Button looks and sizes (ui-ux-design-system.md 7.3). No variant has a border; the warm variant is for
 * Play only.
 */
export const buttonVariants = cva(
  'relative inline-flex shrink-0 cursor-pointer touch-target items-center justify-center gap-2 whitespace-nowrap no-underline transition-[transform,background-color,color] duration-150 disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      variant: {
        solid: 'bg-ink text-bg font-bold',
        soft: 'bg-surf2 text-ink font-semibold',
        accent: 'bg-acc-fill text-white font-bold',
        warm: 'bg-acc2 text-on-warm font-extrabold',
        /** The confirm button of a destructive action ("Delete game"). Text in the page colour passes AA. */
        danger: 'bg-danger text-bg font-bold',
      },
      size: {
        /** 54px, the big Play button on the player. */
        play: 'h-13.5 rounded-pill px-8.5 text-title-card shadow-press hover:-translate-y-0.5',
        /** 44px pill. */
        xl: 'h-11 rounded-pill px-5.5 text-body-lg',
        /** 42px pill: the empty-state action. */
        lg: 'h-10.5 rounded-pill px-5 text-body',
        /** 40px, radius 12: header buttons. */
        md: 'h-10 rounded-md px-3.5 text-body-sm',
        /** 38px, radius 10: the player action bar. */
        action: 'h-9.5 rounded-sm px-3 text-meta',
        /** 34px pill: chips and sort options. */
        chip: 'h-8.5 rounded-pill px-3.5 text-meta',
        /** 32px pill. */
        sm: 'h-8 rounded-pill px-3 text-meta',
      },
    },
    defaultVariants: { variant: 'soft', size: 'md' },
  },
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    /** Render the single child (for example a link) with the button's look instead of a `<button>`. */
    asChild?: boolean;
  };

/** A button in one of the four looks. Use `asChild` to give a link the same look. */
export function Button({
  variant,
  size,
  asChild = false,
  className,
  type,
  ...props
}: ButtonProps): JSX.Element {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return <Slot.Root className={classes} {...props} />;
  }
  return <button type={type ?? 'button'} className={classes} {...props} />;
}
