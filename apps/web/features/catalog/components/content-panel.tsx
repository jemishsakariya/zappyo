import { cn } from '@zappyo/ui';
import type { JSX, ReactNode } from 'react';

export type ContentPanelProps = {
  /** The blocks, laid out in up to two columns. */
  children: ReactNode;
  className?: string;
};

/**
 * A large text panel (ui-ux-design-system.md 7.5): the homepage intro and "About + FAQ" on category pages.
 * Its blocks sit in two columns that become one when there is no room.
 */
export function ContentPanel({ children, className }: ContentPanelProps): JSX.Element {
  return (
    <div
      className={cn(
        'grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-8 rounded-3xl bg-surf p-8 [&_p]:text-body [&_p]:leading-[1.6] [&_p]:text-mute',
        className,
      )}
    >
      {children}
    </div>
  );
}
