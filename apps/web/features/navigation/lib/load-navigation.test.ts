import { describe, expect, it, vi } from 'vitest';

import { logServerWarning } from '@/lib/server-log';
import { getNavigation, type Menus } from '@/services/navigation.service';

import {
  isExternalHref,
  loadMenus,
  loadSiteNavigation,
  navigationLinkFrom,
  siteMenusFrom,
} from './load-navigation';
import { NO_MENUS } from './navigation';
import { loadSidebarCategories } from './sidebar-categories';

vi.mock('@/services/navigation.service', () => ({ getNavigation: vi.fn() }));
vi.mock('./sidebar-categories', () => ({ loadSidebarCategories: vi.fn() }));
vi.mock('@/lib/server-log', () => ({ logServerWarning: vi.fn() }));

const MENUS: Menus = {
  header: [{ label: 'Blog', href: '/blog', icon: null, opensNewTab: false }],
  main: [
    { label: 'Home', href: '/', icon: 'home', opensNewTab: false },
    { label: 'Trending', href: '/trending-games', icon: 'trending', opensNewTab: false },
  ],
  footer: [
    {
      title: 'Games',
      links: [{ label: 'All games', href: '/games', icon: null, opensNewTab: false }],
    },
    {
      title: 'Friends',
      links: [{ label: 'Our studio', href: 'https://studio.test', icon: null, opensNewTab: true }],
    },
  ],
  social: [
    { label: 'YouTube', href: 'https://youtube.test/@zappyo', icon: null, opensNewTab: true },
  ],
};

describe('isExternalHref', () => {
  it('treats a site path as this site and anything else as another site', () => {
    expect(isExternalHref('/games')).toBe(false);
    expect(isExternalHref('/')).toBe(false);
    expect(isExternalHref('https://studio.test')).toBe(true);
    expect(isExternalHref('//studio.test/page')).toBe(true);
  });
});

describe('navigationLinkFrom', () => {
  it('keeps an icon the website draws and leaves out one it does not know', () => {
    const home = { label: 'Home', href: '/', icon: 'home', opensNewTab: false };
    expect(navigationLinkFrom(home).icon).toBe('home');
    expect(navigationLinkFrom({ ...home, icon: 'rocket' }).icon).toBeUndefined();
    expect(navigationLinkFrom({ ...home, icon: 'toString' }).icon).toBeUndefined();
    expect(navigationLinkFrom({ ...home, icon: null }).icon).toBeUndefined();
  });
});

describe('siteMenusFrom', () => {
  it('maps every menu in the API’s order and marks links to other sites', () => {
    expect(siteMenusFrom(MENUS)).toEqual({
      header: [
        { label: 'Blog', href: '/blog', icon: undefined, isExternal: false, opensNewTab: false },
      ],
      main: [
        { label: 'Home', href: '/', icon: 'home', isExternal: false, opensNewTab: false },
        {
          label: 'Trending',
          href: '/trending-games',
          icon: 'trending',
          isExternal: false,
          opensNewTab: false,
        },
      ],
      footer: [
        {
          title: 'Games',
          links: [
            {
              label: 'All games',
              href: '/games',
              icon: undefined,
              isExternal: false,
              opensNewTab: false,
            },
          ],
        },
        {
          title: 'Friends',
          links: [
            {
              label: 'Our studio',
              href: 'https://studio.test',
              icon: undefined,
              isExternal: true,
              opensNewTab: true,
            },
          ],
        },
      ],
      social: [
        {
          label: 'YouTube',
          href: 'https://youtube.test/@zappyo',
          icon: undefined,
          isExternal: true,
          opensNewTab: true,
        },
      ],
    });
  });
});

describe('loadMenus', () => {
  it('draws no menus and logs a warning when the API cannot answer', async () => {
    vi.mocked(getNavigation).mockRejectedValue(new Error('down'));
    expect(await loadMenus()).toEqual(NO_MENUS);
    expect(logServerWarning).toHaveBeenCalledWith(
      'The navigation menus could not be loaded; the shell shows no menus.',
      { error: 'down' },
    );
  });
});

describe('loadSiteNavigation', () => {
  it('joins the API’s menus and the catalogue’s sidebar categories', async () => {
    vi.mocked(getNavigation).mockResolvedValue(MENUS);
    const categories = [{ name: 'Racing', href: '/category/racing', colorHue: 60, gamesCount: 3 }];
    vi.mocked(loadSidebarCategories).mockResolvedValue(categories);
    const navigation = await loadSiteNavigation();
    expect(navigation.categories).toEqual(categories);
    expect(navigation.main.map((link) => link.label)).toEqual(['Home', 'Trending']);
    expect(navigation.footer.map((section) => section.title)).toEqual(['Games', 'Friends']);
  });
});
