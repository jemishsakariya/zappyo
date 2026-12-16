'use client';

import { cn } from '@zappyo/ui';
import { usePathname } from 'next/navigation';
import type { JSX } from 'react';

import { isActiveLink, type NavigationLink } from '../lib/navigation';
import { MenuLink } from './menu-link';

type HeaderNavProps = {
  readonly links: readonly NavigationLink[];
  /** In the header from 640px; in the phone drawer, as rows under the main links. */
  readonly placement: 'header' | 'drawer';
  /** Called after a link is followed: the drawer closes. */
  readonly onNavigate?: (() => void) | undefined;
};

const LINK_CLASS = {
  header:
    'flex h-10 items-center rounded-md px-3 text-body-sm font-semibold whitespace-nowrap text-ink no-underline hover:bg-surf2 aria-[current=page]:bg-surf2',
  drawer:
    'flex h-10.5 items-center rounded-md px-2.25 text-body font-semibold whitespace-nowrap text-ink no-underline pointer-coarse:h-11 hover:bg-surf2 aria-[current=page]:bg-surf2',
} as const;

/**
 * The header menu's links (an admin-made menu, empty by default). From 640px they sit in the header beside
 * the logo; on a phone, where the header has no room, the drawer lists them under the main links. Draws
 * nothing without links.
 */
export function HeaderNav({ links, placement, onNavigate }: HeaderNavProps): JSX.Element | null {
  const pathname = usePathname();
  if (links.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label="Header"
      className={cn(
        placement === 'header'
          ? 'hidden max-w-1/3 min-w-0 shrink-0 overflow-hidden tablet:block'
          : 'mt-3 border-t border-line pt-3',
      )}
    >
      <ul
        className={cn('flex', placement === 'header' ? 'items-center gap-1' : 'flex-col gap-0.5')}
      >
        {links.map((link) => {
          const active = !link.isExternal && isActiveLink(pathname, link.href);
          return (
            <li key={`${link.href} ${link.label}`}>
              <MenuLink
                link={link}
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate?.()}
                className={LINK_CLASS[placement]}
              >
                {link.label}
              </MenuLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
