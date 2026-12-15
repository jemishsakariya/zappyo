'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { JSX } from 'react';

import { NAV_ICONS } from '@zappyo/ui';

import { isActiveLink, type NavigationLink } from '../lib/navigation';

type SidebarNavProps = {
  readonly links: readonly NavigationLink[];
  /** Called after a link is followed: the drawer closes. */
  readonly onNavigate?: (() => void) | undefined;
};

/**
 * The sidebar's main links. In the 64px rail only the icon squares show: the label stays for screen
 * readers and appears as the tooltip (`title`). The rail is detected with a container query on the
 * sidebar, so the same markup serves the open sidebar, the rail and the phone drawer.
 */
export function SidebarNav({ links, onNavigate }: SidebarNavProps): JSX.Element {
  const pathname = usePathname();

  return (
    <nav aria-label="Main">
      <ul className="flex flex-col gap-0.5">
        {links.map((link) => {
          const active = isActiveLink(pathname, link.href);
          const Icon = link.icon === undefined ? null : NAV_ICONS[link.icon];
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                title={link.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate?.()}
                className="flex h-10.5 items-center gap-3 overflow-hidden rounded-md pointer-coarse:h-11 px-2.25 text-body font-semibold whitespace-nowrap text-ink no-underline hover:bg-surf2 aria-[current=page]:bg-surf2"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-surf2 text-acc [&_svg]:size-3.5">
                  {Icon === null ? null : <Icon aria-hidden />}
                </span>
                <span className="@max-[120px]/sidebar:sr-only">{link.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
