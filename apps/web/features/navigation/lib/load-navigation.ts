import { isNavIconName } from '@zappyo/ui';

import { logServerWarning } from '@/lib/server-log';
import { getNavigation, type MenuLink, type Menus } from '@/services/navigation.service';

import { NO_MENUS, type NavigationLink, type SiteNavigation } from './navigation';
import { loadSidebarCategories } from './sidebar-categories';

/**
 * Whether an address leads to another site. The API gives a site path (starting with one `/`) or an https
 * address; anything that is not a site path is treated as another site's, so it always gets a safe `rel`.
 */
export function isExternalHref(href: string): boolean {
  return !href.startsWith('/') || href.startsWith('//');
}

/** One API link as the shell draws it. An icon the website cannot draw is left out. */
export function navigationLinkFrom(link: MenuLink): NavigationLink {
  return {
    label: link.label,
    href: link.href,
    icon: link.icon !== null && isNavIconName(link.icon) ? link.icon : undefined,
    isExternal: isExternalHref(link.href),
    opensNewTab: link.opensNewTab,
  };
}

/** The API's menus in the shape the shell draws, every list in the API's order. */
export function siteMenusFrom(menus: Menus): Omit<SiteNavigation, 'categories'> {
  return {
    header: menus.header.map(navigationLinkFrom),
    main: menus.main.map(navigationLinkFrom),
    footer: menus.footer.map((section) => ({
      title: section.title,
      links: section.links.map(navigationLinkFrom),
    })),
    social: menus.social.map(navigationLinkFrom),
  };
}

/**
 * The menus from the API (`navigation` tag). If the API cannot answer, the shell draws no menus rather than
 * links an admin may have removed; the warning says why, and the page itself still renders.
 */
export async function loadMenus(): Promise<Omit<SiteNavigation, 'categories'>> {
  try {
    return siteMenusFrom(await getNavigation());
  } catch (error) {
    logServerWarning('The navigation menus could not be loaded; the shell shows no menus.', {
      error: error instanceof Error ? error.message : String(error),
    });
    return NO_MENUS;
  }
}

/** Everything the shell's menus show: the API's menus and the sidebar's categories, read together. */
export async function loadSiteNavigation(): Promise<SiteNavigation> {
  const [menus, categories] = await Promise.all([loadMenus(), loadSidebarCategories()]);
  return { ...menus, categories };
}
