import { screen, waitFor, within } from '@testing-library/react';
import type { AdminCollectionSummary, ListCollectionsQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { collectionPage, sampleCollectionSummary } from '@/test/collection-samples';
import { memoryRouter } from '@/test/memory-router';

import { CollectionsScreen } from './collections-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listCollections:
    vi.fn<(params: ListCollectionsQuery) => Promise<ListResult<AdminCollectionSummary>>>(),
  getCollection: vi.fn(),
  createCollection: vi.fn(),
  updateCollection: vi.fn(),
  replaceCollectionGames: vi.fn(),
  deleteCollection: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('../api/collections.api', () => api);

let stored: AdminCollectionSummary[] = [];

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<CollectionsScreen />, { permissions: ['collections.manage'] });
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
  memoryRouter.reset('/collections');
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  stored = [
    sampleCollectionSummary(),
    sampleCollectionSummary({
      id: 'puzzle-week',
      title: 'Puzzle week',
      status: 'DRAFT',
      gamesCount: 1,
      publishedAt: null,
    }),
  ];
  api.listCollections.mockImplementation((params) =>
    Promise.resolve(collectionPage(stored, params)),
  );
});

describe('the collections table', () => {
  it('shows a loading state, then each collection with its address, visibility and games', async () => {
    renderScreen();
    expect(screen.getByText('Loading the collections')).toBeDefined();
    const racing = await rowOf('Racing picks');
    expect(within(racing).getByText('/collection/racing-picks')).toBeDefined();
    expect(within(racing).getByText('Published')).toBeDefined();
    expect(within(racing).getByText('2 games')).toBeDefined();
    const puzzle = await rowOf('Puzzle week');
    expect(within(puzzle).getByText('Draft')).toBeDefined();
    expect(within(puzzle).getByText('1 game')).toBeDefined();
    expect((await rowOf('Racing picks')).querySelector('a')?.getAttribute('href')).toBe(
      '/collections/racing-picks',
    );
  });

  it('marks a collection kept out of search results (P4-AD-02)', async () => {
    stored = [sampleCollectionSummary({ isIndexable: false })];
    renderScreen();
    expect(within(await rowOf('Racing picks')).getByText('Not in search')).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.listCollections.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-9' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the collections')).toBeDefined();
    expect(screen.getByText(/req-9/)).toBeDefined();
  });

  it('shows the empty state, which links to the form', async () => {
    stored = [];
    renderScreen();
    expect(await screen.findByText('No collections yet')).toBeDefined();
    const links = screen.getAllByRole('link', { name: 'New collection' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/collections/new',
      '/collections/new',
    ]);
  });

  it('filters by visibility on the server', async () => {
    memoryRouter.reset('/collections?status=DRAFT');
    renderScreen();
    await rowOf('Puzzle week');
    expect(screen.queryByRole('link', { name: 'Racing picks' })).toBeNull();
    expect(api.listCollections).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DRAFT' }),
      expect.anything(),
    );
  });

  it('deletes a collection after asking', async () => {
    api.deleteCollection.mockImplementation((id) => {
      stored = stored.filter((collection) => collection.id !== id);
      return Promise.resolve();
    });
    const user = renderScreen();
    await rowOf('Puzzle week');
    await user.click(screen.getByRole('button', { name: 'Actions for Puzzle week' }));
    await user.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Delete…' }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Delete "Puzzle week"?')).toBeDefined();
    await user.click(within(dialog).getByRole('button', { name: 'Delete collection' }));
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Puzzle week' })).toBeNull();
    });
    expect(api.deleteCollection).toHaveBeenCalledWith('puzzle-week');
    expect(currentToasts().map((item) => item.message)).toContain(
      'Puzzle week deleted. The website updates within a few seconds.',
    );
  });
});
