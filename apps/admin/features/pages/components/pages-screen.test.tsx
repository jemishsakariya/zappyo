import { screen, waitFor, within } from '@testing-library/react';
import type { AdminPageSummary, ListPagesQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';
import { pagesPage, samplePageSummary } from '@/test/page-samples';

import { menusText } from './pages.columns';
import { PagesScreen } from './pages-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listPages: vi.fn<(params: ListPagesQuery) => Promise<ListResult<AdminPageSummary>>>(),
  deletePage: vi.fn<(id: string) => Promise<void>>(),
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
      { page: 1, pageSize: 24, status: 'DRAFT', sort: '-updatedAt' },
      expect.anything(),
    );
  });

  it('says when nothing matches a filter', async () => {
    memoryRouter.reset('/pages?q=nothing');
    renderScreen();
    expect(await screen.findByText('No pages match these filters')).toBeDefined();
  });

  it('deletes a page after asking', async () => {
    api.deletePage.mockImplementation((id) => {
      stored = stored.filter((page) => page.id !== id);
      return Promise.resolve();
    });
    const user = renderScreen();
    await rowOf('Old terms');
    await user.click(screen.getByRole('button', { name: 'Actions for Old terms' }));
    await user.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Delete…' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Delete "Old terms"?')).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Delete page' }));
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Old terms' })).toBeNull();
    });
    expect(api.deletePage).toHaveBeenCalledWith('old-terms');
    expect(currentToasts().map((item) => item.message)).toContain(
      'Old terms deleted. The website updates within a few seconds.',
    );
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
