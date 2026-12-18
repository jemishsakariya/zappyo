import { screen, waitFor, within } from '@testing-library/react';
import type { AdminPage, AdminPageSummary, ListPagesQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';
import { pagesPage, samplePage, samplePageSummary } from '@/test/page-samples';

import { menusText } from './pages.columns';
import { PagesScreen } from './pages-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listPages: vi.fn<(params: ListPagesQuery) => Promise<ListResult<AdminPageSummary>>>(),
  deletePage: vi.fn<(id: string) => Promise<void>>(),
  restorePage: vi.fn<(id: string) => Promise<AdminPage>>(),
  pagePath: (id: string) => `/pages/${id}`,
}));
vi.mock('../api/pages.api', () => api);

let stored: AdminPageSummary[] = [];

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<PagesScreen />, { permissions: ['pages.manage'] });
}

async function rowOf(title: string): Promise<HTMLElement> {
  const link = await screen.findByRole('link', { name: title });
  const row = link.closest('tr');
  if (row === null) {
    throw new Error(`No row for ${title}.`);
  }
  return row;
}

beforeEach(() => {
  memoryRouter.reset('/pages');
  toast.clear();
  api.listPages.mockReset();
  api.deletePage.mockReset();
  api.restorePage.mockReset();
  stored = [
    samplePageSummary(),
    samplePageSummary({
      id: 'privacy-policy',
      title: 'Privacy policy',
      status: 'DRAFT',
      showInFooter: true,
      showInHeader: true,
      needsLegalReview: true,
      publishedAt: null,
      updatedBy: null,
    }),
    samplePageSummary({
      id: 'winter-news',
      title: 'Winter news',
      status: 'SCHEDULED',
      scheduledPublishAt: '2026-12-20T09:00:00.000Z',
      showInFooter: false,
      isIndexable: false,
    }),
    samplePageSummary({ id: 'old-terms', title: 'Old terms', status: 'UNPUBLISHED' }),
  ];
  api.listPages.mockImplementation((params) => Promise.resolve(pagesPage(stored, params)));
});

describe('the pages table', () => {
  it('shows a loading state, then each page with its address, status, menus and last change', async () => {
    renderScreen();
    expect(screen.getByText('Loading the pages')).toBeDefined();
    const about = await rowOf('About us');
    expect(within(about).getByText('/about')).toBeDefined();
    expect(within(about).getByText('Footer')).toBeDefined();
    expect(within(about).getByText('2 Dec 2026')).toBeDefined();
    expect(within(about).getByText('Rita Editor')).toBeDefined();
    expect(within(about).getByRole('link', { name: 'About us' }).getAttribute('href')).toBe(
      '/pages/about',
    );

    const privacy = await rowOf('Privacy policy');
    expect(within(privacy).getByText('Header and footer')).toBeDefined();
    expect(within(privacy).getByText('Needs legal review')).toBeDefined();
    expect(within(privacy).getByText('—')).toBeDefined();
    const winter = await rowOf('Winter news');
    expect(within(winter).getByText(/^20 Dec 2026, \d\d:\d\d$/)).toBeDefined();
    expect(within(winter).getByText('None')).toBeDefined();
    expect(within(winter).getByText('Not in search')).toBeDefined();
  });

  it('labels each status with the content status mapping', async () => {
    renderScreen();
    expect(within(await rowOf('About us')).getByText('Published')).toBeDefined();
    expect(within(await rowOf('Privacy policy')).getByText('Draft')).toBeDefined();
    expect(within(await rowOf('Winter news')).getByText('Scheduled')).toBeDefined();
    expect(within(await rowOf('Old terms')).getByText('Unpublished')).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.listPages.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-3' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the pages')).toBeDefined();
    expect(screen.getByText(/req-3/)).toBeDefined();
  });

  it('shows the empty state, which links to the editor', async () => {
    stored = [];
    renderScreen();
    expect(await screen.findByText('No pages yet')).toBeDefined();
    const links = screen.getAllByRole('link', { name: 'New page' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/pages/new', '/pages/new']);
  });

  it('filters by status and searches on the server', async () => {
    const user = renderScreen();
    await rowOf('About us');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'DRAFT');
    await rowOf('Privacy policy');
    expect(screen.queryByRole('link', { name: 'About us' })).toBeNull();
    expect(memoryRouter.current()).toBe('/pages?status=DRAFT');
    expect(api.listPages).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, status: 'DRAFT', sort: '-updatedAt', deleted: 'exclude' },
      expect.anything(),
    );
  });

  it('says when nothing matches a filter', async () => {
    memoryRouter.reset('/pages?q=nothing');
    renderScreen();
    expect(await screen.findByText('No pages match these filters')).toBeDefined();
  });

  it('links to the bin', async () => {
    renderScreen();
    await rowOf('About us');
    expect(screen.getByRole('link', { name: 'Bin' }).getAttribute('href')).toBe('/pages/trash');
  });

  it('moves a page to the bin after asking, and Undo brings it back as a draft', async () => {
    const oldTerms = stored.find((page) => page.id === 'old-terms');
    api.deletePage.mockImplementation((id) => {
      stored = stored.filter((page) => page.id !== id);
      return Promise.resolve();
    });
    api.restorePage.mockImplementation(() => {
      stored =
        oldTerms === undefined ? stored : [...stored, { ...oldTerms, status: 'DRAFT' as const }];
      return Promise.resolve(samplePage({ id: 'old-terms', title: 'Old terms', status: 'DRAFT' }));
    });
    const user = renderScreen();
    await rowOf('Old terms');
    await user.click(screen.getByRole('button', { name: 'Actions for Old terms' }));
    await user.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Move to bin' }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: "Move 'Old terms' to the bin?",
    });
    expect(
      within(dialog).getByText(
        'It leaves the website at once. The menus stop linking to it. You can restore it from the bin as a draft.',
      ),
    ).toBeDefined();
    expect(api.deletePage).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Move page to bin' }));
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Old terms' })).toBeNull();
    });
    expect(api.deletePage).toHaveBeenCalledWith('old-terms');
    const moved = currentToasts().find((item) => item.kind === 'success');
    expect(moved?.message).toBe(
      "'Old terms' moved to the bin. The website updates within a few seconds.",
    );
    const undo = moved?.kind === 'success' ? moved.action : undefined;
    expect(undo?.label).toBe('Undo');
    expect(api.restorePage).not.toHaveBeenCalled();
    undo?.onAction();
    await waitFor(() => {
      expect(currentToasts().map((item) => item.message)).toContain(
        "'Old terms' restored as a draft",
      );
    });
    expect(api.restorePage).toHaveBeenCalledWith('old-terms');
    expect(within(await rowOf('Old terms')).getByText('Draft')).toBeDefined();
  });

  it('says why Undo failed when the slug was taken meanwhile', async () => {
    api.deletePage.mockResolvedValue(undefined);
    api.restorePage.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'SLUG_TAKEN',
        message:
          'Another page now uses this slug. Change that page’s slug first, then restore this one.',
        requestId: 'req-8',
      }),
    );
    const user = renderScreen();
    await rowOf('Old terms');
    await user.click(screen.getByRole('button', { name: 'Actions for Old terms' }));
    await user.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Move to bin' }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Move page to bin',
      }),
    );
    await waitFor(() => {
      expect(currentToasts().filter((item) => item.kind === 'success')).toHaveLength(1);
    });
    const moved = currentToasts().find((item) => item.kind === 'success');
    if (moved?.kind === 'success') {
      moved.action?.onAction();
    }
    await waitFor(() => {
      expect(currentToasts().find((item) => item.kind === 'error')?.message).toBe(
        'Another page now uses this slug. Change that page’s slug first, then restore this one.',
      );
    });
  });
});

describe('menusText', () => {
  it('names the menus that may list a page', () => {
    expect(menusText({ showInHeader: true, showInFooter: true })).toBe('Header and footer');
    expect(menusText({ showInHeader: true, showInFooter: false })).toBe('Header');
    expect(menusText({ showInHeader: false, showInFooter: true })).toBe('Footer');
    expect(menusText({ showInHeader: false, showInFooter: false })).toBe('None');
  });
});
