'use client';

import { cn, hueStyle } from '@zappyo/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { JSX } from 'react';

import { isActiveLink, type SidebarCategory } from '../lib/navigation';

type SidebarCategoriesProps = {
  readonly categories: readonly SidebarCategory[];
  /** Called after a link is followed: the drawer closes. */
  readonly onNavigate?: (() => void) | undefined;
};

/**
 * The sidebar's "Categories" group (ui-ux-design-system.md 7.1, `SidebarCategoryItem`): a divider, the
 * heading, then each category with its swatch, name and number of games. In the rail only the swatches
 * show; the name stays for screen readers and as the tooltip. Draws nothing without categories.
 */
export function SidebarCategories({
  categories,
  onNavigate,
}: SidebarCategoriesProps): JSX.Element | null {
  const pathname = usePathname();
  if (categories.length === 0) {
    return null;
  }

  return (
    <nav aria-labelledby="sidebar-categories" className="mt-3 border-t border-line pt-3">
      <h2
        id="sidebar-categories"
        className="px-2.25 pb-2 label-mono text-mute @max-[120px]/sidebar:sr-only"
      >
        Categories
      </h2>
      <ul className="flex flex-col gap-0.5">
        {categories.map((category) => {
          const active = isActiveLink(pathname, category.href);
          return (
            <li key={category.href}>
              <Link
                href={category.href}
                title={category.name}
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate?.()}
                className="flex h-9.5 items-center gap-3 overflow-hidden rounded-md pointer-coarse:h-11 px-2.25 text-body-sm font-medium whitespace-nowrap text-ink no-underline hover:bg-surf2 aria-[current=page]:bg-surf2"
              >
                <span
                  aria-hidden="true"
                  style={category.colorHue === null ? undefined : hueStyle(category.colorHue)}
                  className={cn(
                    'size-7 shrink-0 rounded-[9px]',
                    category.colorHue === null ? 'bg-line' : 'bg-swatch',
                  )}
                />
                <span className="min-w-0 flex-1 truncate @max-[120px]/sidebar:sr-only">
                  {category.name}
                </span>
                <span className="label-mono text-mute normal-case @max-[120px]/sidebar:hidden">
                  <span className="sr-only">, </span>
                  {category.gamesCount}
                  <span className="sr-only"> games</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
