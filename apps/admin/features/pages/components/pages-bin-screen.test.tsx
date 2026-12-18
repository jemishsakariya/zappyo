import { screen, waitFor, within } from '@testing-library/react';
import type { AdminPage, AdminPageSummary, ListPagesQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { textOf } from '@/test/dom-text';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';
import { pagesPage, samplePage, samplePageSummary } from '@/test/page-samples';

import { PagesBinScreen } from './pages-bin-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listPages: vi.fn<(params: ListPagesQuery) => Promise<ListResult<AdminPageSummary>>>(),
  restorePage: vi.fn<(id: string) => Promise<AdminPage>>(),
  pagePath: (id: string) => `/pages/${id}`,
}));
vi.mock('../api/pages.api', () => api);

const BINNED_AT = '2026-12-10T09:30:00.000Z';

/** The pages the mocked API holds in the bin. */
let binned: AdminPageSummary[] = [];

function renderBin(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<PagesBinScreen />, { permissions: ['pages.manage'] });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

async function rowOf(title: string): Promise<HTMLElement> {
  const row = (await screen.findByText(title)).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${title}.`);
  }
  return row;
}

async function chooseRestore(user: ReturnType<typeof renderInPanel>, title: string): Promise<void> {
  await rowOf(title);
  await user.click(screen.getByRole('button', { name: `Actions for ${title}` }));
  await user.click(
    within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Restore' }),
  );
}

beforeEach(() => {
  memoryRouter.reset('/pages/trash');
  toast.clear();
  api.listPages.mockReset();
  api.restorePage.mockReset();
  binned = [
    samplePageSummary({
      id: 'old-terms',
      slug: 'old-terms',
      title: 'Old terms',
      status: 'PUBLISHED',
      deletedAt: BINNED_AT,
      updatedAt: BINNED_AT,
    }),
    samplePageSummary({
      id: 'winter-news',
      slug: 'winter-news',
      title: 'Winter news',
      status: 'SCHEDULED',
      deletedAt: BINNED_AT,
      updatedAt: BINNED_AT,
    }),
  ];
  api.listPages.mockImplementation((params) => Promise.resolve(pagesPage(binned, params)));
});

describe('the pages bin', () => {
  it('shows a loading state, then asks the API for the pages in the bin only', async () => {
    renderBin();
    expect(screen.getByText('Loading the pages in the bin')).toBeDefined();
    const row = await rowOf('Old terms');
    expect(api.listPages.mock.calls[0]?.[0]).toMatchObject({ deleted: 'only', page: 1 });
    expect(screen.getByRole('heading', { level: 1, name: 'Bin' })).toBeDefined();
    expect(textOf(row)).toContain('/old-terms');
    expect(textOf(row)).toContain('Published');
    expect(textOf(row)).toContain('10 Dec 2026');
    expect(within(row).queryByRole('link')).toBeNull();
    expect(textOf(await rowOf('Winter news'))).toContain('Scheduled');
    expect(screen.getByRole('link', { name: 'Back to the pages' }).getAttribute('href')).toBe(
      '/pages',
    );
  });

  it('shows the error state with the request id', async () => {
    api.listPages.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-3' }),
    );
    renderBin();
    expect(await screen.findByText('We could not load the pages in the bin')).toBeDefined();
    expect(screen.getByText(/req-3/)).toBeDefined();
  });

  it('says when the bin is empty', async () => {
    binned = [];
    renderBin();
    expect(await screen.findByText('The bin is empty')).toBeDefined();
    expect(
      screen.getByText('Pages moved to the bin wait here until they are restored.'),
    ).toBeDefined();
  });

  it('restores a page as a draft after asking, and loads the bin again', async () => {
    api.restorePage.mockImplementation((id) => {
      binned = binned.filter((page) => page.id !== id);
      return Promise.resolve(samplePage({ id, title: 'Old terms', status: 'DRAFT' }));
    });
    const user = renderBin();
    await chooseRestore(user, 'Old terms');
    const dialog = await screen.findByRole('alertdialog', { name: "Restore 'Old terms'?" });
    expect(textOf(dialog)).toContain(
      'It comes back as a draft with its revisions and SEO fields, and stays off the website until you publish it. Add it to a menu again if it was in one.',
    );
    expect(api.restorePage).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Restore page' }));

    await waitFor(() => {
      expect(successToasts()).toEqual(["'Old terms' restored as a draft"]);
    });
    expect(api.restorePage).toHaveBeenCalledWith('old-terms');
    await waitFor(() => {
      expect(screen.queryByText('Old terms')).toBeNull();
    });
  });

  it('keeps the dialog open with the reason when another page took the slug', async () => {
    api.restorePage.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'SLUG_TAKEN',
        message:
          'Another page now uses this slug. Change that page’s slug first, then restore this one.',
        requestId: 'req-9',
      }),
    );
    const user = renderBin();
    await chooseRestore(user, 'Old terms');
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Restore page' }));

    expect(textOf(await within(dialog).findByRole('alert'))).toBe(
      'Another page now uses this slug. Change that page’s slug first, then restore this one.',
    );
    expect(successToasts()).toEqual([]);
    expect(screen.getByText('Old terms')).toBeDefined();
  });
});
