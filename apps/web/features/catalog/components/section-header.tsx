import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

export type SectionHeaderProps = {
  title: string;
  /** The `id` of the heading, so the section can be named by it (`aria-labelledby`). */
  headingId?: string;
  /** "See all", "History": a link on the right. */
  link?: { href: string; label: string };
  /** Other things on the right instead, for example the category chips of "Trending now". */
  children?: ReactNode;
};

/** A section's `h2` with an optional link or controls on the right (ui-ux-design-system.md 7.2). */
export function SectionHeader({
  title,
  headingId,
  link,
  children,
}: SectionHeaderProps): JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 id={headingId} className="text-title-section">
        {title}
      </h2>
      {children}
      {link === undefined ? null : (
        <Link
          href={link.href}
          className="relative inline-flex touch-target items-center text-body-sm font-semibold text-acc no-underline hover:underline"
        >
          {link.label}
        </Link>
      )}
    </div>
  );
}
