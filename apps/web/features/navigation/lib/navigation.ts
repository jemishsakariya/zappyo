import type { NavIconName } from '@zappyo/ui';

/*
 * The shape the shell draws its menus from. Until the navigation resource exists (backend Phase 4) the
 * data is `DEFAULT_NAVIGATION`; then the service maps the API's menus into this same shape.
 */

/** One link in a menu, with its URL already built. */
export type NavigationLink = {
  readonly label: string;
  readonly href: string;
  /** Sidebar items show an icon from the allowed list. */
  readonly icon?: NavIconName | undefined;
};

/** One row of the sidebar's "Categories" group. */
export type SidebarCategory = {
  readonly name: string;
  readonly href: string;
  /** The swatch's hue, or `null` for the neutral colour. */
  readonly colorHue: number | null;
  readonly gamesCount: number;
};

/** A footer column: a heading and its links. */
export type NavigationSection = {
  readonly title: string;
  readonly links: readonly NavigationLink[];
};

export type SiteNavigation = {
  /** The sidebar's main links. */
  readonly main: readonly NavigationLink[];
  /** The footer columns after the brand column. */
  readonly footer: readonly NavigationSection[];
  /** The sidebar's "Categories" group (P3-FE-06); empty draws no group. */
  readonly categories: readonly SidebarCategory[];
};

/**
 * Whether a link is the page being shown: `/` only on the home page; any other link on its own page and on
 * the pages under it (`/blog` stays active on `/blog/my-post`).
 */
export function isActiveLink(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
