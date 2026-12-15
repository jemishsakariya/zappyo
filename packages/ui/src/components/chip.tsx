import type { JSX, ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { hueStyle } from '../lib/hue.js';
import type { LinkComponent } from '../lib/link.js';

export type ChipProps = {
  href: string;
  children: ReactNode;
  /** A category hue: shows a 10×10 dot in the category swatch before the text. */
  hue?: number;
  linkComponent?: LinkComponent;
  className?: string;
};

/** A pill link, for example to a category. Hover darkens the border. */
export function Chip({
  href,
  children,
  hue,
  linkComponent: Link = 'a',
  className,
}: ChipProps): JSX.Element {
  return (
    <Link
      href={href}
      className={cn(
        'relative inline-flex h-8.5 touch-target items-center gap-2 rounded-pill border border-line bg-surf px-3.5 text-meta font-semibold text-ink no-underline transition-colors hover:border-ink',
        className,
      )}
    >
      {hue === undefined ? null : (
        <span
          aria-hidden="true"
          className="size-2.5 rounded-[3px] bg-swatch"
          style={hueStyle(hue)}
        />
      )}
      {children}
    </Link>
  );
}
