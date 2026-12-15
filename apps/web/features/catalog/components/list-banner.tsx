import { cn, hueStyle } from '@zappyo/ui';
import type { JSX, ReactNode } from 'react';

export type ListBannerProps = {
  /** The page's `h1`. */
  title: string;
  description?: string | undefined;
  /** The banner's colour: a category's hue or the list's fixed hue; `null` for the neutral colours. */
  hue: number | null;
  /** Drawn on the right: the sort switch. */
  children?: ReactNode;
};

/**
 * The coloured banner at the top of a list page (ui-ux-design-system.md 7.5): the tint, a tilted shape in
 * the swatch, the `h1`, the description, and the sort switch on the right.
 */
export function ListBanner({ title, description, hue, children }: ListBannerProps): JSX.Element {
  return (
    <div
      style={hue === null ? undefined : hueStyle(hue)}
      className={cn(
        'relative flex flex-wrap items-end justify-between gap-5 overflow-hidden rounded-3xl p-7',
        hue === null ? 'bg-surf2' : 'bg-tint',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute -top-10 -right-7.5 size-45 rotate-18 rounded-[44px] opacity-90',
          hue === null ? 'bg-line' : 'bg-swatch',
        )}
      />
      <div className="relative flex max-w-160 flex-col gap-2">
        <h1 className="text-display-list leading-none">{title}</h1>
        {description === undefined || description === '' ? null : (
          <p className="text-body text-ink/80">{description}</p>
        )}
      </div>
      {children === undefined ? null : <div className="relative">{children}</div>}
    </div>
  );
}
