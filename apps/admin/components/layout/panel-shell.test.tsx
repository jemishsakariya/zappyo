import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminCurrentSession, PermissionKey } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionProvider } from '@/components/providers/session-provider';
import { UserMenu } from '@/features/auth';
import { createQueryClient } from '@/services/query-client';
import { sampleSession } from '@/test/sample-session';

import { PageBreadcrumbs } from './breadcrumbs';
import { PanelShell } from './panel-shell';
import { SIDEBAR_STORAGE_KEY } from './sidebar-storage';

const nav = vi.hoisted(() => ({ pathname: '/' }));
const { sendWithoutData, setCsrfToken, loadPage } = vi.hoisted(() => ({
  sendWithoutData: vi.fn(),
  setCsrfToken: vi.fn(),
  loadPage: vi.fn(),
}));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));
vi.mock('@/services/api-client', () => ({ apiClient: { sendWithoutData, setCsrfToken } }));
vi.mock('@/lib/browser-navigation', () => ({ loadPage }));

/**
 * jsdom has no media queries: this answers the two the sidebar asks, `(width < 64rem)` and
 * `(width >= 80rem)`, for a chosen screen width.
 */
function setScreenWidth(pixels: number): void {
  vi.stubGlobal('matchMedia', (query: string) => {
    const match = /\(width (<|>=) (\d+)rem\)/.exec(query);
    const limit = Number(match?.[2] ?? 0) * 16;
    return {
      matches: match?.[1] === '<' ? pixels < limit : pixels >= limit,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
  });
}

const EVERYTHING: PermissionKey[] = ['dashboard.view', 'admin-users.manage'];

function renderShell(
  overrides: Partial<AdminCurrentSession> = {},
  page: React.ReactNode = <p>Page content</p>,
): void {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SessionProvider session={sampleSession({ permissions: EVERYTHING, ...overrides })}>
        <PanelShell topBarEnd={<UserMenu />}>{page}</PanelShell>
      </SessionProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  nav.pathname = '/';
  setScreenWidth(1440);
  localStorage.clear();
  delete document.documentElement.dataset.sidebar;
  sendWithoutData.mockReset().mockResolvedValue(undefined);
  setCsrfToken.mockReset();
  loadPage.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the sidebar', () => {
  it('shows only the items the admin may open', () => {
    renderShell({ permissions: ['dashboard.view'] });
    const sidebar = screen.getByRole('navigation', { name: 'Main' });
    expect(within(sidebar).getByRole('link', { name: 'Dashboard' })).toBeDefined();
    expect(within(sidebar).queryByRole('link', { name: 'Admin users' })).toBeNull();
    expect(within(sidebar).queryByText('System')).toBeNull();
  });

  it('marks the item the current page belongs to, also on a page under it', () => {
    nav.pathname = '/system/admin-users/0190f0e8-7c3a-7d6e-9b1a-2b3c4d5e6f70';
    renderShell();
    const sidebar = screen.getByRole('navigation', { name: 'Main' });
    expect(
      within(sidebar).getByRole('link', { name: 'Admin users' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(
      within(sidebar).getByRole('link', { name: 'Dashboard' }).hasAttribute('aria-current'),
    ).toBe(false);
    expect(within(sidebar).getByRole('link', { name: 'Roles' }).hasAttribute('aria-current')).toBe(
      false,
    );
  });

  it('switches between open and icons from the menu button and remembers the choice', async () => {
    setScreenWidth(1100);
    const user = userEvent.setup();
    renderShell();
    const toggle = screen.getByRole('button', { name: 'Toggle menu' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe('panel-sidebar');

    await user.click(toggle);
    expect(document.documentElement.dataset.sidebar).toBe('open');
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('open');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    await user.click(toggle);
    expect(document.documentElement.dataset.sidebar).toBe('rail');
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('rail');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps a saved choice over the screen width', () => {
    document.documentElement.dataset.sidebar = 'rail';
    renderShell();
    expect(screen.getByRole('button', { name: 'Toggle menu' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
  });

  it('opens as an overlay below 1024px and closes when a link is followed', async () => {
    setScreenWidth(800);
    const user = userEvent.setup();
    renderShell();
    const toggle = screen.getByRole('button', { name: 'Toggle menu' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    await user.click(toggle);
    const overlay = screen.getByRole('dialog', { name: 'Menu' });
    expect(document.documentElement.dataset.sidebar).toBeUndefined();
    await user.click(within(overlay).getByRole('link', { name: 'Roles' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull();
    });
  });
});

describe('the top bar', () => {
  it('has a skip link to the page and the page in main', () => {
    renderShell();
    expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe(
      '#main',
    );
    expect(screen.getByRole('main').id).toBe('main');
    expect(within(screen.getByRole('main')).getByText('Page content')).toBeDefined();
  });

  it('shows the breadcrumbs: the sidebar item, then what the page added', async () => {
    nav.pathname = '/system/admin-users/0190f0e8-7c3a-7d6e-9b1a-2b3c4d5e6f70';
    const crumbs = [{ label: 'Ada Lovelace' }];
    renderShell({}, <PageBreadcrumbs items={crumbs} />);
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Admin users' }).getAttribute('href')).toBe(
      '/system/admin-users',
    );
    expect((await within(trail).findByText('Ada Lovelace')).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('shows only the item name on the item page itself', () => {
    nav.pathname = '/system/roles';
    renderShell();
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).queryByRole('link')).toBeNull();
    expect(trail.textContent).toBe('Roles');
  });
});

describe('the user menu', () => {
  it('shows the name, email and roles, links to My account and signs out', async () => {
    const user = userEvent.setup();
    renderShell({
      roles: [
        { key: 'super-admin', name: 'Super Admin' },
        { key: 'editor', name: 'Editor' },
      ],
    });
    await user.click(screen.getByRole('button', { name: 'Account menu for Ada' }));
    const menu = screen.getByRole('menu');
    expect(menu.textContent).toContain('ada@zappyo.games');
    expect(menu.textContent).toContain('Super Admin, Editor');
    expect(within(menu).getByRole('menuitem', { name: 'My account' }).getAttribute('href')).toBe(
      '/account',
    );

    await user.click(within(menu).getByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => {
      expect(loadPage).toHaveBeenCalledWith('/login');
    });
    expect(sendWithoutData).toHaveBeenCalledWith('POST', '/auth/logout');
    expect(setCsrfToken).toHaveBeenCalledWith(null);
  });
});
