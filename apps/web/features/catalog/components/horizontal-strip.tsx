import { cn } from '@zappyo/ui';
import type { JSX, ReactNode } from 'react';

export type HorizontalStripProps = {
  /** The accessible name of the strip, usually the section's title. */
  label: string;
  /** The items, each an `<li>`. */
  children: ReactNode;
  className?: string;
};

/**
 * A row that scrolls sideways (ui-ux-design-system.md 6): "Continue playing", "New this week". It scrolls
 * with touch, a trackpad, or the arrow keys once it has focus (it is a named, focusable region), and only
 * the strip scrolls: it never makes the page itself scroll sideways.
 */
export function HorizontalStrip({ label, children, className }: HorizontalStripProps): JSX.Element {
  return (
    <div
      role="region"
      aria-label={label}
      // A focusable region, so keyboard users can scroll it with the arrow keys.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className={cn('-mx-1 min-w-0 overflow-x-auto overscroll-x-contain px-1 pt-1 pb-3', className)}
    >
      <ul className="flex w-max gap-3.5">{children}</ul>
    </div>
  );
}
