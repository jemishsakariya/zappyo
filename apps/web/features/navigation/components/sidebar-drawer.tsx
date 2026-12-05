'use client';

import type { JSX } from 'react';

import { Drawer, DrawerContent } from '@zappyo/ui';

import type { NavigationLink } from '../lib/navigation';
import { SidebarNav } from './sidebar-nav';
import { useSidebar } from './sidebar-state';

type SidebarDrawerProps = {
  readonly links: readonly NavigationLink[];
};

/** The sidebar as a drawer below 640px, opened by the menu button. Following a link closes it. */
export function SidebarDrawer({ links }: SidebarDrawerProps): JSX.Element {
  const { drawerOpen, setDrawerOpen } = useSidebar();

  return (
    <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
      <DrawerContent
        title="Menu"
        closeLabel="Close menu"
        className="@container/sidebar px-2.5 pb-3.5"
      >
        <SidebarNav
          links={links}
          onNavigate={() => {
            setDrawerOpen(false);
          }}
        />
      </DrawerContent>
    </Drawer>
  );
}
