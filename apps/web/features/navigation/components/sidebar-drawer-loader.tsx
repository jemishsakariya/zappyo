'use client';

import dynamic from 'next/dynamic';
import { useState, type JSX } from 'react';

import type { NavigationLink, SidebarCategory } from '../lib/navigation';
import { useSidebar } from './sidebar-state';

/**
 * The drawer's code (the dialog, focus trap and scroll lock) is loaded the first time the menu button opens
 * it, not with every page (kyp/frontend/performance.md section 5, P8-FE-02).
 */
const SidebarDrawer = dynamic(() =>
  import('./sidebar-drawer').then((drawerModule) => drawerModule.SidebarDrawer),
);

type SidebarDrawerLoaderProps = {
  readonly links: readonly NavigationLink[];
  readonly headerLinks: readonly NavigationLink[];
  readonly categories: readonly SidebarCategory[];
};

/**
 * Draws nothing until the drawer is first opened; from then on the drawer stays mounted, so closing it
 * animates and returns focus like any dialog.
 */
export function SidebarDrawerLoader(props: SidebarDrawerLoaderProps): JSX.Element | null {
  const { drawerOpen } = useSidebar();
  const [wasOpened, setWasOpened] = useState(false);
  if (drawerOpen && !wasOpened) {
    // Remembered during render (React's "state from earlier renders" pattern), so no extra effect runs.
    setWasOpened(true);
  }
  return wasOpened || drawerOpen ? <SidebarDrawer {...props} /> : null;
}
