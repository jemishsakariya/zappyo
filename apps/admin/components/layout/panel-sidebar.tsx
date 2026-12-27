'use client';

import type { JSX } from 'react';

import { Drawer, DrawerContent } from '@zappyo/ui';

import { SidebarNav } from './sidebar-nav';
import { useSidebar } from './sidebar-state';

/** The name at the top of the sidebar. Shortened to "Z" in the icon column. */
function Brand(): JSX.Element {
  return (
    <p className="flex h-14 shrink-0 items-center px-3 text-body font-bold whitespace-nowrap @max-[120px]/sidebar:justify-center @max-[120px]/sidebar:px-0 @max-[120px]/sidebar:text-title-card">
      <span className="@max-[120px]/sidebar:hidden">Zappyo Admin</span>
      <span aria-hidden="true" className="hidden @max-[120px]/sidebar:inline">
        Z
      </span>
    </p>
  );
}

/**
 * The sidebar (kyp/adminpanel/ui-ux.md section 2). From 1024px it is a column beside the page, 248px open
 * or 64px icons only (from `<html data-sidebar>` or the screen width); its links stay in view in a sticky
 * inner box. In the icon column that box scrolls without showing a scrollbar, which would take a quarter of
 * the 64px. Below 1024px the column is gone and the overlay, opened from the top bar, takes over.
 */
export function PanelSidebar(): JSX.Element {
  const { overlayOpen, setOverlayOpen } = useSidebar();
  return (
    <>
      <aside
        id="panel-sidebar"
        aria-label="Sidebar"
        className="hidden w-16 shrink-0 border-r border-line bg-surf lg:block xl:w-62 [[data-sidebar=open]_&]:w-62 [[data-sidebar=rail]_&]:w-16"
      >
        <div className="@container/sidebar sticky top-0 h-dvh">
          <div className="flex h-full scrollbar-slim flex-col overflow-x-hidden overflow-y-auto px-2 pb-4 @max-[120px]/sidebar:scrollbar-hidden">
            <Brand />
            <SidebarNav />
          </div>
        </div>
      </aside>
      <Drawer open={overlayOpen} onOpenChange={setOverlayOpen}>
        <DrawerContent
          title="Menu"
          closeLabel="Close menu"
          className="@container/sidebar px-2 pb-4"
        >
          <SidebarNav
            onNavigate={() => {
              setOverlayOpen(false);
            }}
          />
        </DrawerContent>
      </Drawer>
    </>
  );
}
