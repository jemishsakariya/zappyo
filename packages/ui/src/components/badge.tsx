import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes, JSX } from 'react';

import { cn } from '../lib/cn.js';

const badgeVariants = cva('inline-flex items-center rounded-xs uppercase', {
  variants: {
    kind: {
      new: 'bg-new-bg text-new-ink',
      hot: 'bg-acc2 text-on-warm',
      top: 'bg-acc3 text-on-warm',
    },
    size: {
      /** 10px text, padding 3px 7px. */
      md: 'px-1.75 py-0.75 text-badge',
      /** 11px text, padding 3px 8px: large tiles. */
      lg: 'px-2 py-0.75 text-badge-lg',
    },
  },
  defaultVariants: { size: 'md' },
});

/** The three badges a game can show. Which one is decided by the API. */
export type BadgeKind = 'new' | 'hot' | 'top';

const BADGE_TEXT: Record<BadgeKind, string> = { new: 'New', hot: 'Hot', top: 'Top' };

export type BadgeProps = Omit<HTMLAttributes<HTMLSpanElement>, 'children'> &
  VariantProps<typeof badgeVariants> & {
    kind: BadgeKind;
  };

/** NEW, HOT or TOP on a game tile or card. A game shows at most one. */
export function Badge({ kind, size, className, ...props }: BadgeProps): JSX.Element {
  return (
    <span className={cn(badgeVariants({ kind, size }), className)} {...props}>
      {BADGE_TEXT[kind]}
    </span>
  );
}
