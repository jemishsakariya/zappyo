import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ButtonHTMLAttributes, JSX, Ref } from 'react';

import { cn } from '../lib/cn.js';

const iconButtonVariants = cva(
  'relative inline-flex shrink-0 cursor-pointer touch-target items-center justify-center no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4.5',
  {
    variants: {
      variant: {
        soft: 'bg-surf2 text-ink',
        solid: 'bg-ink text-bg',
      },
      shape: {
        square: '',
        round: 'rounded-pill',
      },
      size: {
        /** 40×40, radius 12 when square. */
        md: 'size-10',
        /** 38×38, radius 10 when square: the player action bar. */
        action: 'size-9.5',
      },
    },
    compoundVariants: [
      { shape: 'square', size: 'md', className: 'rounded-md' },
      { shape: 'square', size: 'action', className: 'rounded-sm' },
    ],
    defaultVariants: { variant: 'soft', shape: 'square', size: 'md' },
  },
);

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> &
  VariantProps<typeof iconButtonVariants> & {
    /** What the button does, read by screen readers. Required: the button shows only an icon. */
    'aria-label': string;
    /** Render the single child (for example a link) with this look. */
    asChild?: boolean;
    /** The button element, for focus handling (a menu button that a dialog returns focus to). */
    ref?: Ref<HTMLButtonElement>;
  };

/** A button that shows only an icon. It always has an `aria-label`. */
export function IconButton({
  variant,
  shape,
  size,
  asChild = false,
  className,
  type,
  ...props
}: IconButtonProps): JSX.Element {
  const classes = cn(iconButtonVariants({ variant, shape, size }), className);
  if (asChild) {
    return <Slot.Root className={classes} {...props} />;
  }
  return <button type={type ?? 'button'} className={classes} {...props} />;
}
