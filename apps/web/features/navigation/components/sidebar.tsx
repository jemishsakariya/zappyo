import type { JSX } from 'react';

import type { SiteNavigation } from '../lib/navigation';
import { SidebarCategories } from './sidebar-categories';
import { SidebarDrawerLoader } from './sidebar-drawer-loader';
import { SidebarNav } from './sidebar-nav';

type SidebarProps = {
  readonly navigation: SiteNavigation;
};

/**
 * The sidebar (ui-ux-design-system.md 7.1). From 640px it is a column beside the page: its background and
 * border stretch with the page, so they reach the bottom of a long page, while the links stay in view in a
 * sticky inner box that scrolls on its own. The width comes from `<html data-sidebar>` (the saved choice)
 * or the screen width; below 640px the column is gone and the drawer takes over (its code loads on first
 * open).
 */
export function Sidebar({ navigation }: SidebarProps): JSX.Element {
  return (
    <>
      <aside
        id="site-sidebar"
        className="hidden w-16 shrink-0 border-r border-line bg-surf transition-[width] duration-200 ease-out tablet:block desktop:w-58 [[data-sidebar=open]_&]:w-58 [[data-sidebar=rail]_&]:w-16"
      >
        <div className="@container/sidebar sticky top-16 h-[calc(100vh-64px)] overflow-x-hidden overflow-y-auto px-2.5 py-3.5">
          <SidebarNav links={navigation.main} />
          <SidebarCategories categories={navigation.categories} />
        </div>
      </aside>
      <SidebarDrawerLoader
        links={navigation.main}
        headerLinks={navigation.header}
        categories={navigation.categories}
      />
    </>
  );
}
