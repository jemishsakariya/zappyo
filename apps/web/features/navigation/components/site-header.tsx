import type { JSX } from 'react';

import { ThemeToggle } from '@/features/theme';

import type { SiteBrand } from '../lib/load-brand';
import { FavoritesButton, LoginButton } from './header-buttons';
import { Logo } from './logo';
import { SearchBox } from './search-box';
import { SidebarToggle } from './sidebar-toggle';

type SiteHeaderProps = {
  readonly brand: SiteBrand;
  /** Player accounts are optional; the setting arrives with them in Phase 3. */
  readonly registrationEnabled: boolean;
};

/** The sticky 64px header (ui-ux-design-system.md 7.1). */
export function SiteHeader({ brand, registrationEnabled }: SiteHeaderProps): JSX.Element {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-surf px-4 tablet:gap-3.5">
      <SidebarToggle />
      <Logo brand={brand} placement="header" />
      <div className="flex min-w-0 flex-1 justify-center">
        <SearchBox />
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <FavoritesButton />
        <ThemeToggle />
        {registrationEnabled ? <LoginButton /> : null}
      </div>
    </header>
  );
}
