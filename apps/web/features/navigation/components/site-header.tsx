import type { JSX } from 'react';

import { AccountButton } from '@/features/account';
import { ThemeToggle } from '@/features/theme';

import type { SiteBrand } from '../lib/load-brand';
import type { NavigationLink } from '../lib/navigation';
import { FavoritesButton } from './header-buttons';
import { HeaderNav } from './header-nav';
import { Logo } from './logo';
import { SearchBox } from './search-box';
import { SidebarToggle } from './sidebar-toggle';

type SiteHeaderProps = {
  readonly brand: SiteBrand;
  /** The header menu's links, after the search box from 640px. */
  readonly links: readonly NavigationLink[];
  /** Player accounts are open (`registrationOpen`): the header shows "Log in" or the player. */
  readonly registrationEnabled: boolean;
};

/**
 * The sticky 64px header (ui-ux-design-system.md 7.1). From 640px the search box starts where the open
 * sidebar ends (232px): the header's padding (16px), the menu button and logo's fixed width (202px) and
 * the gap (14px) add up to the sidebar's `w-58`. It stays there when the sidebar is collapsed.
 */
export function SiteHeader({ brand, links, registrationEnabled }: SiteHeaderProps): JSX.Element {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-surf px-4 tablet:gap-3.5">
      <div className="flex shrink-0 items-center gap-2 tablet:w-50.5 tablet:gap-3.5">
        <SidebarToggle />
        <Logo brand={brand} placement="header" />
      </div>
      <div className="flex min-w-0 flex-1 justify-center tablet:min-w-40 tablet:justify-start">
        <SearchBox collapsesOnPhone />
      </div>
      <HeaderNav links={links} placement="header" />
      <div className="flex shrink-0 items-center gap-2">
        <FavoritesButton />
        <ThemeToggle />
        {registrationEnabled ? <AccountButton /> : null}
      </div>
    </header>
  );
}
