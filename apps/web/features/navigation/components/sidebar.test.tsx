import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SIDEBAR_STORAGE_KEY } from '../lib/sidebar-storage';
import type { NavigationLink } from '../lib/navigation';
import { SidebarDrawer } from './sidebar-drawer';
import { SidebarNav } from './sidebar-nav';
import { SidebarProvider } from './sidebar-state';
import { SidebarToggle } from './sidebar-toggle';

const pathname = vi.hoisted(() => ({ current: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

const LINKS: NavigationLink[] = [
  { label: 'Home', href: '/', icon: 'home' },
  { label: 'New games', href: '/new-games', icon: 'new-games' },
  { label: 'Favorites', href: '/favorites', icon: 'favorites' },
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

describe('SidebarToggle', () => {
  function Shell(): React.JSX.Element {
    return (
      <SidebarProvider>
        <SidebarToggle />
        <SidebarDrawer links={LINKS} />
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
    expect(window.localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBeNull();

    await user.click(within(drawer).getByRole('link', { name: 'Favorites' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
