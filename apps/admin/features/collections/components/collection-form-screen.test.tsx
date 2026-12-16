import { cleanup, screen, waitFor, within } from '@testing-library/react';
import type {
  AdminCategory,
  AdminCollection,
  AdminGameListItem,
  AdminSeoMetadata,
  ReplaceCollectionGamesBody,
  UpdateCollectionBody,
} from '@zappyo/validation';
import type { JSX } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type * as Catalogue from '@/components/pickers/catalogue';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleCategoryTree } from '@/test/category-samples';
import { sampleCollection } from '@/test/collection-samples';
import { gamePage, sampleGame } from '@/test/game-samples';
import { sampleSectionGame } from '@/test/homepage-samples';
import { memoryRouter } from '@/test/memory-router';
import { sampleSeoMetadata } from '@/test/seo-samples';

import type { NewCollectionBody } from '../api/collections.api';
import { EditCollectionScreen, NewCollectionScreen } from './collection-form-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listCollections: vi.fn(),
  getCollection: vi.fn<(id: string) => Promise<AdminCollection>>(),
  createCollection: vi.fn<(body: NewCollectionBody) => Promise<AdminCollection>>(),
  updateCollection: vi.fn<(id: string, body: UpdateCollectionBody) => Promise<AdminCollection>>(),
  replaceCollectionGames:
    vi.fn<(id: string, body: ReplaceCollectionGamesBody) => Promise<AdminCollection>>(),
  deleteCollection: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('../api/collections.api', () => api);

const seoApi = vi.hoisted(() => ({
  getSeoMetadata: vi.fn<(target: string, id: string) => Promise<AdminSeoMetadata>>(),
  saveSeoMetadata: vi.fn(),
}));
vi.mock('@/features/seo/api/seo.api', () => seoApi);

const calls = vi.hoisted(() => ({
  searchGames: vi.fn<(search: Catalogue.GameSearch) => Promise<ListResult<AdminGameListItem>>>(),
  readCategoryTree: vi.fn<() => Promise<AdminCategory[]>>(),
}));
vi.mock('@/components/pickers/catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  searchGames: calls.searchGames,
  readCategoryTree: calls.readCategoryTree,
}));

// The real editor is tested on its own; here a plain stand-in holds the value.
vi.mock('@/components/rich-text', () => ({
  RichTextField: ({ name, label }: { name: string; label: string }): JSX.Element => {
    const { control } = useFormContext();
    const { field } = useController({ control, name });
    return (
      <label>
        {label}
        <textarea
          value={typeof field.value === 'string' ? field.value : ''}
          onChange={(event) => {
            field.onChange(event.target.value);
          }}
        />
      </label>
    );
  },
}));

const UPDATED_AT = '2026-12-02T10:00:00.000Z';
const SAVED_AT = '2026-12-03T10:00:00.000Z';

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-9' });
}

const PERMISSIONS = ['collections.manage', 'games.view'] as const;

function renderEdit(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<EditCollectionScreen collectionId="racing-picks" />, {
    permissions: [...PERMISSIONS],
  });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

/** The titles in the games list, in order. */
function gameTitles(): string[] {
  const list = screen.getByRole('list', { name: 'Games of Racing picks' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.querySelector('span.font-medium')?.textContent ?? '');
}

beforeEach(() => {
  memoryRouter.reset('/collections/racing-picks');
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.getCollection.mockResolvedValue(sampleCollection());
  seoApi.getSeoMetadata.mockReset().mockResolvedValue(
    sampleSeoMetadata({
      entityType: 'collection',
      entityId: 'racing-picks',
      label: 'Racing picks',
    }),
  );
  api.replaceCollectionGames.mockImplementation((_id, body) =>
    Promise.resolve(
      sampleCollection({
        updatedAt: SAVED_AT,
        games: body.gameIds.map((id) =>
          sampleSectionGame({ id, title: id === 'car-wash' ? 'Car Wash' : 'Car Racing' }),
        ),
      }),
    ),
  );
  calls.searchGames.mockReset().mockResolvedValue(
    gamePage([sampleGame({ id: 'puzzle-box', title: 'Puzzle Box', status: 'PUBLISHED' })], {
      page: 1,
      pageSize: 20,
      sort: 'title',
      deleted: 'exclude',
      status: 'PUBLISHED',
    }),
  );
  calls.readCategoryTree.mockReset().mockResolvedValue(sampleCategoryTree());
});

describe('a new collection', () => {
  it('is created as a draft and opens for its games', async () => {
    api.createCollection.mockResolvedValue(sampleCollection({ id: 'col-new' }));
    const user = renderInPanel(<NewCollectionScreen />, { permissions: [...PERMISSIONS] });
    await user.type(screen.getByLabelText('Title (required)'), 'Racing picks');
    expect(screen.getByLabelText('Slug (required)')).toHaveProperty('value', 'racing-picks');
    await user.click(screen.getByRole('button', { name: 'Create collection' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/collections/col-new');
    });
    expect(api.createCollection).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Racing picks',
        slug: 'racing-picks',
        status: 'DRAFT',
        coverMediaId: null,
      }),
    );
  });

  it('puts a slug another collection uses on the slug field', async () => {
    api.createCollection.mockRejectedValue(
      apiError(409, 'SLUG_TAKEN', 'Another collection already uses this slug.'),
    );
    const user = renderInPanel(<NewCollectionScreen />, { permissions: [...PERMISSIONS] });
    await user.type(screen.getByLabelText('Title (required)'), 'Racing picks');
    await user.click(screen.getByRole('button', { name: 'Create collection' }));
    expect(await screen.findByText('Another collection already uses this slug.')).toBeDefined();
    expect(screen.getByLabelText('Slug (required)').getAttribute('aria-invalid')).toBe('true');
    expect(memoryRouter.push).not.toHaveBeenCalled();
  });
});

describe('editing a collection', () => {
  it('loads, then shows the collection with its games and marks the one players cannot see', async () => {
    renderEdit();
    expect(screen.getByText('Loading the collection')).toBeDefined();
    expect(await screen.findByRole('heading', { name: 'Racing picks' })).toBeDefined();
    expect(gameTitles()).toEqual(['Car Racing', 'Car Wash']);
    const list = screen.getByRole('list', { name: 'Games of Racing picks' });
    const hiddenRow = within(list).getByText('Car Wash').closest('li');
    const shownRow = within(list).getByText('Car Racing').closest('li');
    if (hiddenRow === null || shownRow === null) {
      throw new Error('No game rows.');
    }
    expect(within(hiddenRow).getByText('Not visible to players')).toBeDefined();
    expect(within(shownRow).queryByText('Not visible to players')).toBeNull();
    expect(
      screen.getByText(/1 game not visible to players is left out of the website/),
    ).toBeDefined();
  });

  it('links to the collection on the website only while it is published', async () => {
    renderEdit();
    const view = await screen.findByRole('link', { name: 'View on site (opens in a new tab)' });
    expect(view.getAttribute('href')).toBe('https://site.example.test/collection/racing-picks');
    cleanup();

    api.getCollection.mockResolvedValue(sampleCollection({ status: 'DRAFT' }));
    renderEdit();
    await screen.findByRole('heading', { name: 'Racing picks' });
    expect(screen.queryByRole('link', { name: /View on site/ })).toBeNull();
  });

  it('warns that the old address will redirect when a published collection’s slug changes (P4-AD-04)', async () => {
    const user = renderEdit();
    const slug = await screen.findByLabelText('Slug (required)');
    await user.type(slug, '-2');
    expect(screen.getByText(/the old address redirects to it/)).toBeDefined();
    cleanup();

    api.getCollection.mockResolvedValue(sampleCollection({ status: 'DRAFT' }));
    const second = renderEdit();
    await second.type(await screen.findByLabelText('Slug (required)'), '-2');
    expect(screen.queryByText(/the old address redirects to it/)).toBeNull();
  });

  it('says when the collection does not exist', async () => {
    api.getCollection.mockRejectedValue(apiError(404, 'NOT_FOUND', 'Not found.'));
    renderEdit();
    expect(await screen.findByText('This collection does not exist')).toBeDefined();
  });

  it('saves a new order of the games with the updatedAt it loaded', async () => {
    const user = renderEdit();
    await screen.findByRole('heading', { name: 'Racing picks' });
    screen.getByRole('button', { name: 'Move Car Racing' }).focus();
    await user.keyboard(' {ArrowDown} ');
    await waitFor(() => {
      expect(api.replaceCollectionGames).toHaveBeenCalledWith('racing-picks', {
        gameIds: ['car-wash', 'car-racing'],
        updatedAt: UPDATED_AT,
      });
    });
    await waitFor(() => {
      expect(gameTitles()).toEqual(['Car Wash', 'Car Racing']);
    });
  });

  it('removes a game, then sends the newer updatedAt with the next change', async () => {
    const user = renderEdit();
    await screen.findByRole('heading', { name: 'Racing picks' });
    await user.click(screen.getByRole('button', { name: 'Remove Car Wash' }));
    await waitFor(() => {
      expect(gameTitles()).toEqual(['Car Racing']);
    });
    expect(api.replaceCollectionGames).toHaveBeenCalledWith('racing-picks', {
      gameIds: ['car-racing'],
      updatedAt: UPDATED_AT,
    });
    expect(successToasts()).toContain(
      'Car Wash removed. The website updates within a few seconds.',
    );

    await user.click(screen.getByRole('button', { name: 'Remove Car Racing' }));
    await waitFor(() => {
      expect(api.replaceCollectionGames).toHaveBeenLastCalledWith('racing-picks', {
        gameIds: [],
        updatedAt: SAVED_AT,
      });
    });
  });

  it('adds games from the picker', async () => {
    const user = renderEdit();
    await screen.findByRole('heading', { name: 'Racing picks' });
    await user.click(screen.getByRole('button', { name: 'Choose games…' }));
    const list = await screen.findByRole('list', { name: 'Matching games' });
    const row = (await within(list).findByText('Puzzle Box')).closest('li');
    if (row === null) {
      throw new Error('No row for Puzzle Box.');
    }
    await user.click(within(row).getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Use these games' }));
    await waitFor(() => {
      expect(api.replaceCollectionGames).toHaveBeenCalledWith('racing-picks', {
        gameIds: ['car-racing', 'car-wash', 'puzzle-box'],
        updatedAt: UPDATED_AT,
      });
    });
    expect(successToasts()).toContain('Games saved. The website updates within a few seconds.');
  });

  it('saves the details with the updatedAt it loaded, and a taken slug shows on the slug field', async () => {
    api.updateCollection
      .mockRejectedValueOnce(
        apiError(409, 'SLUG_TAKEN', 'Another collection already uses this slug.'),
      )
      .mockImplementationOnce((_id, body) =>
        Promise.resolve(sampleCollection({ slug: body.slug ?? 'x', updatedAt: SAVED_AT })),
      );
    const user = renderEdit();
    const slug = await screen.findByLabelText('Slug (required)');
    await user.clear(slug);
    await user.type(slug, 'fast-cars');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Another collection already uses this slug.')).toBeDefined();
    expect(slug.getAttribute('aria-invalid')).toBe('true');
    expect(api.updateCollection).toHaveBeenCalledWith(
      'racing-picks',
      expect.objectContaining({ slug: 'fast-cars', updatedAt: UPDATED_AT }),
    );

    await user.clear(slug);
    await user.type(slug, 'quick-cars');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateCollection).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('/collection/quick-cars')).toBeDefined();
  });

  it('deletes the collection after asking, then goes back to the list', async () => {
    api.deleteCollection.mockResolvedValue(undefined);
    const user = renderEdit();
    await screen.findByRole('heading', { name: 'Racing picks' });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete collection' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/collections');
    });
    expect(api.deleteCollection).toHaveBeenCalledWith('racing-picks');
  });

  it('starts indexable and leaves the index switch to the SEO card (P4-AD-02)', async () => {
    renderEdit();
    await screen.findByRole('heading', { name: 'Racing picks' });
    expect(screen.queryByLabelText('Search engines may list its page')).toBeNull();
    const seo = await screen.findByRole('form', { name: 'Search engines and sharing' });
    expect(
      within(seo).getByRole('switch', { name: 'Search engines may list this page' }),
    ).toBeDefined();
    expect(seoApi.getSeoMetadata).toHaveBeenCalledWith(
      'collection',
      'racing-picks',
      expect.anything(),
    );
  });

  it('opens read only for an SEO Manager, who may change only the SEO fields (decision 0025 point 3)', async () => {
    renderInPanel(<EditCollectionScreen collectionId="racing-picks" />, {
      permissions: ['games.view', 'seo.manage'],
    });
    await screen.findByRole('heading', { name: 'Racing picks' });
    expect(
      screen.getByText(
        'You can change only the SEO fields of this collection: the rest needs the Manage collections permission.',
      ),
    ).toBeDefined();
    expect(screen.getByLabelText('Title (required)').hasAttribute('readonly')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Choose games…' })).toBeNull();
    const games = screen.getByRole('list', { name: 'Games of Racing picks' });
    expect(within(games).getAllByRole('listitem')).toHaveLength(2);
    // The SEO card saves.
    const seo = await screen.findByRole('form', { name: 'Search engines and sharing' });
    expect(within(seo).getByLabelText('Meta title').hasAttribute('readonly')).toBe(false);
  });
});
