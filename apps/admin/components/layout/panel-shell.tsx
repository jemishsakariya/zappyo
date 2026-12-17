import type { JSX, ReactNode } from 'react';

import { BreadcrumbsProvider, PanelBreadcrumbs } from './breadcrumbs';
import { FocusAfterNavigation } from './focus-after-navigation';
import { PanelSidebar } from './panel-sidebar';
import { SidebarProvider } from './sidebar-state';
import { SidebarToggle } from './sidebar-toggle';

/** The `id` of `<main>`, the target of the skip link. */
export const MAIN_CONTENT_ID = 'main';

type PanelShellProps = {
  /** The right end of the top bar: the theme toggle and the user menu. */
  topBarEnd: ReactNode;
  children: ReactNode;
};

/**
 * The frame of every signed-in screen (kyp/adminpanel/ui-ux.md section 2): the skip link, the sidebar,
 * and beside it the sticky top bar (menu button, breadcrumbs, `topBarEnd`) over the page in `<main>`.
 */
export function PanelShell({ topBarEnd, children }: PanelShellProps): JSX.Element {
  return (
    <SidebarProvider>
      <BreadcrumbsProvider>
        <a
          href={`#${MAIN_CONTENT_ID}`}
          className="sr-only rounded-md bg-ink px-4 py-2.5 text-body-sm font-bold text-bg no-underline focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-60"
        >
          Skip to content
        </a>
        <FocusAfterNavigation targetId={MAIN_CONTENT_ID} />
        <div className="flex min-h-dvh">
          <PanelSidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-bg px-4 lg:px-6">
              <SidebarToggle />
              <PanelBreadcrumbs />
              <div className="ml-auto flex shrink-0 items-center gap-2">{topBarEnd}</div>
            </header>
            <main
              id={MAIN_CONTENT_ID}
              tabIndex={-1}
              className="flex flex-1 flex-col gap-6 p-4 outline-none lg:p-6"
            >
              {children}
            </main>
          </div>
        </div>
      </BreadcrumbsProvider>
    </SidebarProvider>
  );
}
