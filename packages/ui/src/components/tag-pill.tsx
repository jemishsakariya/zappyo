import { cva, type VariantProps } from 'class-variance-authority';
import type { JSX } from 'react';

import { cn } from '../lib/cn.js';
import { hueStyle } from '../lib/hue.js';
import type { LinkComponent } from '../lib/link.js';

const tagPillVariants = cva(
  'relative inline-flex h-8 touch-target items-center rounded-pill px-3 text-meta font-semibold text-ink no-underline transition-colors',
  {
    variants: {
      surface: {
        /** On a surface (`bg-surf`): border only. */
        surface: 'border border-line hover:border-ink',
        /** On the page background: filled with the surface colour. */
        page: 'border border-line bg-surf hover:border-ink',
        /** The category pill: the category tint, bold. Needs `hue`. */
        category: 'bg-tint font-bold',
      },
    },
    defaultVariants: { surface: 'surface' },
  },
);

export type TagPillProps = VariantProps<typeof tagPillVariants> & {
  href: string;
  /** The tag or category name, without the "#". */
  label: string;
  /** The category hue, for `surface="category"`. */
  hue?: number;
  linkComponent?: LinkComponent;
  className?: string;
};

/** "# tag" pill linking to a tag page; with `surface="category"` it is the category pill. */
export function TagPill({
  href,
  label,
  hue,
  surface,
  linkComponent: Link = 'a',
  className,
}: TagPillProps): JSX.Element {
  const isCategory = surface === 'category';
  return (
    <Link
      href={href}
      className={cn(tagPillVariants({ surface }), className)}
      style={hue === undefined ? undefined : hueStyle(hue)}
    >
      {isCategory ? label : `# ${label}`}
    </Link>
  );
}
