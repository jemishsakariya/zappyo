import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminPage,
  ListPageRevisionsQuery,
  PageActionBody,
  PageRevision,
  PageRevisionSummary,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';
import { samplePage } from '@/test/page-samples';

import { PageRevisionsScreen } from './page-revisions-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  pagePath: (id: string) => `/pages/${id}`,
  getPage: vi.fn<(id: string) => Promise<AdminPage>>(),
  listPageRevisions:
    vi.fn<
      (id: string, params: ListPageRevisionsQuery) => Promise<ListResult<PageRevisionSummary>>
    >(),
  getPageRevision: vi.fn<(id: string, revisionId: string) => Promise<PageRevision>>(),
  restorePageRevision:
    vi.fn<(id: string, revisionId: string, body: PageActionBody) => Promise<AdminPage>>(),
}));
vi.mock('../api/pages.api', () => api);

const UPDATED_AT = '2026-12-02T10:00:00.000Z';
const RITA = { id: '01900000-0000-7000-8000-0000000000ad', displayName: 'Rita Editor' };

function summary(
  number: number,
  overrides: Partial<PageRevisionSummary> = {},
): PageRevisionSummary {
  return {
    id: `rev-${String(number)}`,
    revisionNumber: number,
    title: 'About us',
    createdAt: `2026-12-0${String(number)}T09:00:00.000Z`,
    createdBy: RITA,
    ...overrides,
  };
}

const REVISIONS = [summary(3), summary(2, { title: 'About' }), summary(1, { createdBy: null })];

const OLD: PageRevision = {
  ...summary(2, { title: 'About' }),
  contentJson: null,
  contentHtml: '<p>We make free games.</p>',
};

function pageOf(rows: PageRevisionSummary[]): ListResult<PageRevisionSummary> {
  return { data: rows, meta: { page: 1, pageSize: 24, total: rows.length, totalPages: 1 } };
}

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<PageRevisionsScreen pageId="about" />, { permissions: ['pages.manage'] });
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByRole('button', { name }).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${name}.`);
  }
  return row;
}

beforeEach(() => {
  memoryRouter.reset('/pages/about/revisions');
  toast.clear();
  api.getPage.mockReset().mockResolvedValue(samplePage());
  api.listPageRevisions.mockReset().mockResolvedValue(pageOf(REVISIONS));
  api.getPageRevision
    .mockReset()
    .mockImplementation((_id, revisionId) =>
      Promise.resolve(
        revisionId === 'rev-3'
          ? { ...summary(3), contentJson: null, contentHtml: '<p>We make games.</p>' }
          : OLD,
      ),
    );
  api.restorePageRevision.mockReset();
});

describe('the page revisions', () => {
  it('lists every revision with who saved it and when, and marks the current one', async () => {
    renderScreen();
    expect(screen.getByText('Loading the revisions')).toBeDefined();
    expect(await screen.findByRole('heading', { level: 1, name: 'Revisions' })).toBeDefined();
    await screen.findByRole('button', { name: 'Revision 3' });
    expect(within(rowOf('Revision 3')).getByText('Current')).toBeDefined();
    expect(within(rowOf('Revision 2')).queryByText('Current')).toBeNull();
    expect(within(rowOf('Revision 2')).getByText('About')).toBeDefined();
    expect(within(rowOf('Revision 2')).getByText('Rita Editor')).toBeDefined();
    expect(within(rowOf('Revision 2')).getByText(/^2 Dec 2026, \d\d:\d\d$/)).toBeDefined();
    expect(within(rowOf('Revision 1')).getByText('—')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Back to the editor' }).getAttribute('href')).toBe(
      '/pages/about',
    );
    expect(api.listPageRevisions).toHaveBeenCalledWith(
      'about',
      { page: 1, pageSize: 24 },
      expect.anything(),
    );
  });

  it('compares a revision with the current version, marking added and removed text', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Revision 2' }));
    const changes = await screen.findByTestId('text-changes');
    expect(changes.querySelector('del')?.textContent).toBe('Removed: free ');
    expect(changes.querySelector('ins')).toBeNull();
    expect(changes.textContent).toBe('We make Removed: free games.');
    const title = screen.getByTestId('title-change');
    expect(title.querySelector('del')?.textContent).toBe('Removed: About');
    expect(title.querySelector('ins')?.textContent).toBe('Added: About us');
    expect(screen.getByText(/^Saved 2 Dec 2026, \d\d:\d\d by Rita Editor\.$/)).toBeDefined();
  });

  it('reads a revision as it was', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Revision 2' }));
    await user.click(await screen.findByRole('button', { name: 'Read this revision' }));
    expect(await screen.findByText('We make free games.')).toBeDefined();
    expect(screen.getByRole('heading', { level: 3, name: 'About' })).toBeDefined();
  });

  it('offers no restore for the current version', async () => {
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Revision 3' }));
    expect(await screen.findByText('This is the current version.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Restore…' })).toBeNull();
    expect(screen.getByText(/The text is the same in this revision/)).toBeDefined();
  });

  it('restores after asking, as a new revision, and the page shows it', async () => {
    const restored = samplePage({
      title: 'About',
      contentHtml: '<p>We make free games.</p>',
      revisionNumber: 4,
      updatedAt: '2026-12-04T10:00:00.000Z',
    });
    api.restorePageRevision.mockResolvedValue(restored);
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Revision 2' }));
    await user.click(await screen.findByRole('button', { name: 'Restore…' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Restore revision 2?' });
    expect(api.restorePageRevision).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Restore revision' }));
    await waitFor(() => {
      expect(api.restorePageRevision).toHaveBeenCalledWith('about', 'rev-2', {
        updatedAt: UPDATED_AT,
      });
    });
    expect(
      await screen.findByText(/The current one is revision 4\./, { exact: false }),
    ).toBeDefined();
    expect(currentToasts().map((item) => item.message)).toEqual([
      'Revision 2 restored as revision 4. The website updates within a few seconds.',
    ]);
    // The history is read again, and the panel of the restored revision is closed.
    await waitFor(() => {
      expect(api.listPageRevisions).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('button', { name: 'Restore…' })).toBeNull();
  });

  it('opens the stale-update dialog when someone else saved meanwhile, and loads the latest version', async () => {
    api.restorePageRevision.mockRejectedValue(
      new ApiError({ status: 409, code: 'STALE_UPDATE', message: 'Changed.', requestId: 'req-2' }),
    );
    const user = renderScreen();
    await user.click(await screen.findByRole('button', { name: 'Revision 2' }));
    await user.click(await screen.findByRole('button', { name: 'Restore…' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Restore revision 2?' });
    api.getPage.mockResolvedValue(
      samplePage({ revisionNumber: 5, updatedAt: '2026-12-05T10:00:00.000Z' }),
    );
    await user.click(within(confirm).getByRole('button', { name: 'Restore revision' }));
    const stale = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    await user.click(within(stale).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(await screen.findByText(/The current one is revision 5\./)).toBeDefined();
    expect(api.getPage).toHaveBeenCalledTimes(2);
  });

  it('says so when the page does not exist', async () => {
    api.getPage.mockRejectedValue(
      new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Gone.', requestId: null }),
    );
    renderScreen();
    expect(await screen.findByRole('heading', { name: 'This page does not exist' })).toBeDefined();
  });
});
