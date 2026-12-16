import type { JSX, ReactNode } from 'react';

import { routes } from '@/lib/routes';

import type { SiteBrand } from '../lib/load-brand';
import { footerWithoutSubmissionLinks, type SiteNavigation } from '../lib/navigation';
import { Sidebar } from './sidebar';
import { SidebarProvider } from './sidebar-state';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/** The `id` of `<main>`, the target of the skip link. */
export const MAIN_CONTENT_ID = 'main';

type SiteShellProps = {
  readonly brand: SiteBrand;
  readonly navigation: SiteNavigation;
  readonly registrationEnabled: boolean;
  /** Whether developers may submit games (`submissionsOpen`); while closed the footer drops its links. */
  readonly submissionsOpen: boolean;
  /** Drawn at the end of the footer ("Cookie settings" while a consent tool is chosen). */
  readonly footerAction?: ReactNode;
  readonly children: ReactNode;
};

/**
 * Every page's frame: skip link, header, sidebar, the page in `<main>`, footer. The row under the header
 * stretches its children, which is what lets the sidebar's background reach the bottom of a long page.
 * While developer submissions are closed, the footer leaves out its links to `/submit-game` (P6-FE-06).
 */
export function SiteShell({
  brand,
  navigation,
  registrationEnabled,
  submissionsOpen,
  footerAction = null,
  children,
}: SiteShellProps): JSX.Element {
  const footer = submissionsOpen
    ? navigation.footer
    : footerWithoutSubmissionLinks(navigation.footer, routes.submitGame());
  return (
    <SidebarProvider>
      <a
        href={`#${MAIN_CONTENT_ID}`}
        className="sr-only rounded-md bg-ink px-4 py-2.5 text-body-sm font-bold text-bg no-underline focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-60"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh flex-col">
        <SiteHeader
          brand={brand}
          links={navigation.header}
          registrationEnabled={registrationEnabled}
        />
        <div className="flex flex-1">
          <Sidebar navigation={navigation} />
          <div className="min-w-0 flex-1 px-[clamp(14px,2.5vw,32px)] pt-6">
            <div className="mx-auto flex max-w-350 flex-col">
              <main
                id={MAIN_CONTENT_ID}
                tabIndex={-1}
                className="flex flex-col gap-10 outline-none"
              >
                {children}
              </main>
              <SiteFooter
                brand={brand}
                sections={footer}
                social={navigation.social}
                action={footerAction}
              />
            </div>
          </div>
        </div>
      </div>
    </SidebarProvider>
  );
}
