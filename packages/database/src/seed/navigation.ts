/**
 * Seeds the default menus (P4-BE-11): the ones the website drew before admins could edit them (its coded
 * default, removed in P4-FE-11), following the prototype. It runs only when
 * there is no menu at all, so an admin's changes, deletions included, are never undone by a later seed.
 *
 * Run it after `seedPolicyPages`: the footer's About and legal links point at those pages by id, and stay
 * hidden from the public until each page is published. A page that does not exist is left out. The header
 * and social menus start empty.
 */
import { publicPaths, type NavigationLinkType, type NavigationLocation } from '@zappyo/validation';

import type { DatabaseClient } from '../client.js';
import { runInTransaction } from '../transaction.js';

interface DefaultItem {
  label: string;
  linkType: Extract<NavigationLinkType, 'INTERNAL_PATH' | 'PAGE'>;
  /** A path, or for a page its slug (turned into the page's id). */
  target: string;
  icon?: string;
}

interface DefaultMenu {
  key: string;
  location: NavigationLocation;
  title: string;
  items: readonly DefaultItem[];
}

function path(label: string, target: string, icon?: string): DefaultItem {
  return { label, linkType: 'INTERNAL_PATH', target, ...(icon === undefined ? {} : { icon }) };
}

function page(label: string, slug: string): DefaultItem {
  return { label, linkType: 'PAGE', target: slug };
}

export const DEFAULT_NAVIGATION_MENUS: readonly DefaultMenu[] = [
  { key: 'header', location: 'HEADER', title: 'Header', items: [] },
  {
    key: 'sidebar',
    location: 'SIDEBAR',
    title: 'Main menu',
    items: [
      path('Home', publicPaths.home(), 'home'),
      path('Recently played', '/recently-played', 'recently-played'),
      path('New games', publicPaths.newGames(), 'new-games'),
      path('Popular', publicPaths.popularGames(), 'popular'),
      path('Favorites', '/favorites', 'favorites'),
    ],
  },
  {
    key: 'footer-games',
    location: 'FOOTER',
    title: 'Games',
    items: [
      path('New games', publicPaths.newGames()),
      path('Popular games', publicPaths.popularGames()),
      path('All games', publicPaths.games()),
    ],
  },
  {
    key: 'footer-company',
    location: 'FOOTER',
    title: 'Company',
    items: [
      page('About us', 'about-us'),
      path('Blog', publicPaths.blog()),
      path('Contact us', publicPaths.contactUs()),
      path('Submit a game', publicPaths.submitGame()),
    ],
  },
  {
    key: 'footer-legal',
    location: 'FOOTER',
    title: 'Legal',
    items: [
      page('Privacy policy', 'privacy-policy'),
      page('Terms', 'terms-and-conditions'),
      page('Copyright & takedown', 'copyright-and-takedown'),
    ],
  },
  { key: 'social', location: 'SOCIAL', title: 'Social links', items: [] },
];

export interface NavigationSeedReport {
  /** Keys of the menus created; empty when there were menus already. */
  menusCreated: string[];
}

export async function seedNavigationMenus(database: DatabaseClient): Promise<NavigationSeedReport> {
  return runInTransaction(database, async (transaction) => {
    if ((await transaction.navigationMenu.count()) > 0) {
      return { menusCreated: [] };
    }
    const pageSlugs = DEFAULT_NAVIGATION_MENUS.flatMap((menu) =>
      menu.items.filter((item) => item.linkType === 'PAGE').map((item) => item.target),
    );
    const pages = await transaction.contentPage.findMany({
      where: { slug: { in: pageSlugs }, deletedAt: null },
      select: { id: true, slug: true },
    });
    const pageIds = new Map(pages.map((row) => [row.slug, row.id]));
    const locationOrder = new Map<NavigationLocation, number>();
    for (const menu of DEFAULT_NAVIGATION_MENUS) {
      const sortOrder = locationOrder.get(menu.location) ?? 0;
      locationOrder.set(menu.location, sortOrder + 1);
      const items = menu.items.flatMap((item) => {
        const target = item.linkType === 'PAGE' ? pageIds.get(item.target) : item.target;
        return target === undefined ? [] : [{ ...item, target }];
      });
      await transaction.navigationMenu.create({
        data: {
          key: menu.key,
          location: menu.location,
          title: menu.title,
          sortOrder,
          items: { create: items.map((item, index) => ({ ...item, sortOrder: index })) },
        },
      });
    }
    return { menusCreated: DEFAULT_NAVIGATION_MENUS.map((menu) => menu.key) };
  });
}
