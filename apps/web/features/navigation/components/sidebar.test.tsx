import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SIDEBAR_STORAGE_KEY } from '../lib/sidebar-storage';
import type { NavigationLink, SidebarCategory } from '../lib/navigation';
import { SidebarCategories } from './sidebar-categories';
import { SidebarDrawer } from './sidebar-drawer';
import { SidebarNav } from './sidebar-nav';
import { SidebarProvider } from './sidebar-state';
import { SidebarToggle } from './sidebar-toggle';

const pathname = vi.hoisted(() => ({ current: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

const SITE_LINK = { isExternal: false, opensNewTab: false };

const LINKS: NavigationLink[] = [
  { ...SITE_LINK, label: 'Home', href: '/', icon: 'home' },
  { ...SITE_LINK, label: 'New games', href: '/new-games', icon: 'new-games' },
  { ...SITE_LINK, label: 'Favorites', href: '/favorites', icon: 'favorites' },
];

const HEADER_LINKS: NavigationLink[] = [{ ...SITE_LINK, label: 'Blog', href: '/blog' }];

const CATEGORIES: SidebarCategory[] = [
  { name: 'Racing', href: '/category/racing', colorHue: 60, gamesCount: 15 },
  { name: 'Other', href: '/category/other', colorHue: null, gamesCount: 0 },
];

/** jsdom has no `matchMedia`: answer the two shell queries for a chosen window width. */
function setWindowWidth(width: number): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(width < 640px)' ? width < 640 : width >= 900,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

beforeEach(() => {
  pathname.current = '/';
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.sidebar;
  window.localStorage.clear();
});

describe('SidebarNav', () => {
  it('renders a link for every item in the data, in order', () => {
    render(<SidebarNav links={LINKS} />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Home', '/'],
      ['New games', '/new-games'],
      ['Favorites', '/favorites'],
    ]);
  });

  it('draws a link to another site as a plain link with a safe rel, never marked as the page', () => {
    pathname.current = '/';
    render(
      <SidebarNav
        links={[
          ...LINKS,
          {
            label: 'Our studio',
            href: 'https://studio.test/',
            isExternal: true,
            opensNewTab: true,
          },
        ]}
      />,
    );
    const studio = screen.getByRole('link', { name: 'Our studio' });
    expect(studio.getAttribute('href')).toBe('https://studio.test/');
    expect(studio.getAttribute('rel')).toBe('noopener noreferrer');
    expect(studio.getAttribute('target')).toBe('_blank');
    expect(studio.getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('rel')).toBeNull();
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('target')).toBeNull();
  });

  it('keeps the icon square empty for a link without an icon', () => {
    render(<SidebarNav links={[{ ...SITE_LINK, label: 'Blog', href: '/blog' }]} />);
    const blog = screen.getByRole('link', { name: 'Blog' });
    expect(blog.querySelector('svg')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('marks only the link of the current page', () => {
    pathname.current = '/new-games';
    render(<SidebarNav links={LINKS} />);
    expect(screen.getByRole('link', { name: 'New games' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('link', { name: 'Favorites' }).getAttribute('aria-current')).toBeNull();
  });
});

describe('SidebarCategories', () => {
  it('lists each category with its swatch, name and number of games, under a heading', () => {
    render(<SidebarCategories categories={CATEGORIES} />);
    const group = screen.getByRole('navigation', { name: 'Categories' });
    const links = within(group).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Racing, 15 games', '/category/racing'],
      ['Other, 0 games', '/category/other'],
    ]);
    const [racingSwatch, otherSwatch] = links.map((link) => link.querySelector('[aria-hidden]'));
    expect(racingSwatch?.getAttribute('style')).toContain('--hue: 60');
    expect(racingSwatch?.className).toContain('bg-swatch');
    expect(otherSwatch?.className).toContain('bg-line');
  });

  it('marks the category whose page is shown, and its pages below', () => {
    pathname.current = '/category/racing';
    render(<SidebarCategories categories={CATEGORIES} />);
    expect(screen.getByRole('link', { name: /Racing/ }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: /Other/ }).getAttribute('aria-current')).toBeNull();
  });

  it('draws nothing without categories', () => {
    const { container } = render(<SidebarCategories categories={[]} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('SidebarToggle', () => {
  function Shell(): React.JSX.Element {
    return (
      <SidebarProvider>
        <SidebarToggle />
        <SidebarDrawer links={LINKS} headerLinks={HEADER_LINKS} categories={CATEGORIES} />
      </SidebarProvider>
    );
  }

  it('on a desktop switches between open and rail, saves it and updates aria-expanded', async () => {
    setWindowWidth(1440);
    const user = userEvent.setup();
    render(<Shell />);
    const toggle = screen.getByRole('button', { name: 'Toggle menu' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.documentElement.dataset.sidebar).toBe('rail');
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('rail');

    await user.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.documentElement.dataset.sidebar).toBe('open');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('on a tablet starts as the rail unless the open sidebar was saved', () => {
    setWindowWidth(800);
    const { unmount } = render(<Shell />);
    expect(screen.getByRole('button', { name: 'Toggle menu' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
    unmount();

    document.documentElement.dataset.sidebar = 'open';
    render(<Shell />);
    expect(screen.getByRole('button', { name: 'Toggle menu' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('on a phone opens the drawer without saving anything, and a followed link closes it', async () => {
    setWindowWidth(400);
    const user = userEvent.setup();
    render(<Shell />);
    const toggle = screen.getByRole('button', { name: 'Toggle menu' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    await user.click(toggle);
    const drawer = screen.getByRole('dialog', { name: 'Menu' });
    expect(within(drawer).getByRole('navigation', { name: 'Main' })).toBeDefined();
    expect(
      within(within(drawer).getByRole('navigation', { name: 'Header' })).getByRole('link', {
        name: 'Blog',
      }),
    ).toBeDefined();
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBeNull();

    await user.click(within(drawer).getByRole('link', { name: 'Favorites' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
