'use client';

import type { JSX } from 'react';

import { Drawer, DrawerContent } from '@zappyo/ui';

import type { NavigationLink, SidebarCategory } from '../lib/navigation';
import { HeaderNav } from './header-nav';
import { SidebarCategories } from './sidebar-categories';
import { SidebarNav } from './sidebar-nav';
import { useSidebar } from './sidebar-state';

type SidebarDrawerProps = {
  readonly links: readonly NavigationLink[];
  /** The header menu's links: the phone's header has no room for them. */
  readonly headerLinks: readonly NavigationLink[];
  readonly categories: readonly SidebarCategory[];
};

/**
 * The sidebar as a drawer below 640px, opened by the menu button: the main links, the header menu's links
 * and the categories. Following a link closes it.
 */
export function SidebarDrawer({ links, headerLinks, categories }: SidebarDrawerProps): JSX.Element {
  const { drawerOpen, setDrawerOpen } = useSidebar();
  const closeDrawer = (): void => {
    setDrawerOpen(false);
  };

  return (
    <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
      <DrawerContent
        title="Menu"
        closeLabel="Close menu"
        className="@container/sidebar px-2.5 pb-3.5"
      >
        <SidebarNav links={links} onNavigate={closeDrawer} />
        <HeaderNav links={headerLinks} placement="drawer" onNavigate={closeDrawer} />
        <SidebarCategories categories={categories} onNavigate={closeDrawer} />
      </DrawerContent>
    </Drawer>
  );
}
