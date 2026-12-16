import type { NavIconName } from '@zappyo/ui';

/*
 * The shape the shell draws its menus from. `loadSiteNavigation` maps the API's menus (`GET /v1/navigation`)
 * into it; the sidebar's categories come from the catalogue.
 */

/** One link in a menu, with its URL already built. */
export type NavigationLink = {
  readonly label: string;
  /** A path on this site, or an address on another site. */
  readonly href: string;
  /** Sidebar items show an icon from the allowed list. */
  readonly icon?: NavIconName | undefined;
  /** An address on another site: drawn as a plain link with a safe `rel` (`menuLinkAttributes`). */
  readonly isExternal: boolean;
  /** The admin asked for the link to open in a new tab. */
  readonly opensNewTab: boolean;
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

/** Every menu of the shell. An empty list draws nothing. */
export type SiteNavigation = {
  /** The header's links, beside the logo. */
  readonly header: readonly NavigationLink[];
  /** The sidebar's main links. */
  readonly main: readonly NavigationLink[];
  /** The footer columns after the brand column. */
  readonly footer: readonly NavigationSection[];
  /** The social profiles, under the footer's tagline. */
  readonly social: readonly NavigationLink[];
  /** The sidebar's "Categories" group (P3-FE-06); empty draws no group. */
  readonly categories: readonly SidebarCategory[];
};

/** No menu at all: what the shell draws when the navigation cannot be read. */
export const NO_MENUS: Omit<SiteNavigation, 'categories'> = {
  header: [],
  main: [],
  footer: [],
  social: [],
};

/** The `target` and `rel` of a menu link's `<a>`; empty for a link to this site in the same tab. */
export type MenuLinkAttributes = {
  readonly target?: '_blank';
  readonly rel?: string;
};

/**
 * A link to another site gets `rel="noopener noreferrer"`: the other site cannot reach this page through
 * `window.opener` and is not told which page sent the visitor (kyp/frontend/conventions.md section 6). A
 * link opens a new tab only when the admin asked for it.
 */
export function menuLinkAttributes(link: NavigationLink): MenuLinkAttributes {
  return {
    ...(link.opensNewTab ? { target: '_blank' } : {}),
    ...(link.isExternal ? { rel: 'noopener noreferrer' } : {}),
  };
}

/**
 * Whether a link is the page being shown: `/` only on the home page; any other link on its own page and on
 * the pages under it (`/blog` stays active on `/blog/my-post`). A link to another site never is.
 */
export function isActiveLink(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Whether a link leads to the developer submission pages (`/submit-game` and the pages under it). */
export function isSubmissionLink(link: NavigationLink, submitGamePath: string): boolean {
  if (link.isExternal) {
    return false;
  }
  const path = link.href.split(/[?#]/, 1)[0] ?? '';
  return path === submitGamePath || path.startsWith(`${submitGamePath}/`);
}

/**
 * The footer while developer submissions are closed (decision 0028 section 8): no link to the submission
 * pages, and no column left empty by that.
 */
export function footerWithoutSubmissionLinks(
  sections: readonly NavigationSection[],
  submitGamePath: string,
): NavigationSection[] {
  return sections
    .map((section) => ({
      title: section.title,
      links: section.links.filter((link) => !isSubmissionLink(link, submitGamePath)),
    }))
    .filter((section) => section.links.length > 0);
}
