import { screen, waitFor, within } from '@testing-library/react';
import type { AdminCategory, ReorderCategoriesBody, UpdateCategoryBody } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleCategory, sampleCategoryTree } from '@/test/category-samples';
import { memoryRouter } from '@/test/memory-router';

import { CategoriesScreen } from './categories-screen';
import { gamesCountText } from './category-row';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listCategories: vi.fn<() => Promise<AdminCategory[]>>(),
  updateCategory: vi.fn<(id: string, body: UpdateCategoryBody) => Promise<AdminCategory>>(),
  reorderCategories: vi.fn<(body: ReorderCategoriesBody) => Promise<AdminCategory[]>>(),
}));
vi.mock('../api/categories.api', () => api);

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<CategoriesScreen />, { permissions: ['categories.manage'] });
}

/** The rows of the tree, as "-" per level and the name: ['Action', '-Shooter', …]. */
function rows(): string[] {
  const tree = screen.getByRole('list', { name: 'Categories' });
  return within(tree)
    .getAllByRole('listitem')
    .map((row) => {
      const grip = within(row).getByRole('button', { name: /^Move / });
      const name = (grip.getAttribute('aria-label') ?? '').replace(/^Move /, '');
      const level = Number(row.getAttribute('data-depth') ?? '0');
      return `${'-'.repeat(level)}${name}`;
    });
}

/** The row of one category. */
function rowOf(name: string): HTMLElement {
  const grip = screen.getByRole('button', { name: `Move ${name}` });
  const row = grip.closest('li');
  if (row === null) {
    throw new Error(`No row for ${name}`);
  }
  return row;
}

function toastMessages(kind: 'success' | 'error'): string[] {
  return currentToasts()
    .filter((item) => item.kind === kind)
    .map((item) => item.message);
}

/** Opens the row's menu and picks an action. */
async function pickFromMenu(
  user: ReturnType<typeof renderInPanel>,
  name: string,
  action: string,
): Promise<void> {
  await user.click(screen.getByRole('button', { name: `Actions for ${name}` }));
  const menu = await screen.findByRole('menu');
  await user.click(within(menu).getByRole('menuitem', { name: action }));
}

/** The tree after one category's fields change, as the API would return it. */
function withChange(id: string, change: Partial<AdminCategory>): AdminCategory {
  const category = sampleCategoryTree().find((item) => item.id === id);
  if (category === undefined) {
    throw new Error(`No sample ${id}`);
  }
  return { ...category, ...change, updatedAt: '2026-12-01T10:00:00.000Z' };
}

beforeEach(() => {
  memoryRouter.reset('/categories');
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
});

describe('the categories tree: its states', () => {
  it('shows a loading state, then the tree with visibility, the featured flag and the game counts', async () => {
    api.listCategories.mockResolvedValue(sampleCategoryTree());
    renderScreen();
    expect(screen.getByRole('heading', { level: 1, name: 'Categories' })).toBeDefined();
    expect(screen.getByText('Loading the categories').getAttribute('role')).toBe('status');

    await screen.findByRole('list', { name: 'Categories' });
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', 'Puzzle', 'Racing', '-Cars']);
    expect(screen.queryByText('Loading the categories')).toBeNull();

    const action = rowOf('Action');
    expect(within(action).getByText('Featured')).toBeDefined();
    expect(within(action).getByText('Visible')).toBeDefined();
    expect(within(action).getByText('12 games, 9 published')).toBeDefined();
    expect(within(action).getByText('/action')).toBeDefined();

    const puzzle = rowOf('Puzzle');
    expect(within(puzzle).getByText('Hidden')).toBeDefined();
    expect(within(puzzle).queryByText('Featured')).toBeNull();
    expect(within(puzzle).getByText('3 games')).toBeDefined();
    expect(within(rowOf('Shooter')).getByText('1 game')).toBeDefined();
  });

  it('marks a category kept out of search results (P4-AD-02)', async () => {
    api.listCategories.mockResolvedValue(
      sampleCategoryTree().map((category) =>
        category.name === 'Puzzle' ? { ...category, isIndexable: false } : category,
      ),
    );
    renderScreen();
    await screen.findByRole('list', { name: 'Categories' });
    expect(within(rowOf('Puzzle')).getByText('Not in search')).toBeDefined();
    expect(within(rowOf('Action')).queryByText('Not in search')).toBeNull();
  });

  it('says where the order and the featured flag show on the website', async () => {
    renderScreen();
    expect(
      await screen.findByText(
        /the sidebar lists the visible top-level categories in this order\. Featured categories, in this order, fill the homepage’s Popular categories section/,
      ),
    ).toBeDefined();
  });

  it('says when there are no categories', async () => {
    api.listCategories.mockResolvedValue([]);
    renderScreen();
    expect(await screen.findByRole('heading', { name: 'No categories yet' })).toBeDefined();
    const links = screen.getAllByRole('link', { name: 'New category' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/categories/new',
      '/categories/new',
    ]);
    expect(screen.queryByRole('list', { name: 'Categories' })).toBeNull();
  });

  it('says when the tree could not load, and tries again', async () => {
    api.listCategories.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-1' }),
    );
    const user = renderScreen();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByRole('list', { name: 'Categories' })).toBeNull();

    api.listCategories.mockResolvedValue(sampleCategoryTree());
    await user.click(retry);
    await screen.findByRole('list', { name: 'Categories' });
    expect(api.listCategories).toHaveBeenCalledTimes(2);
  });
});

describe('the categories tree: moving categories', () => {
  it('saves a new order among siblings with one request, and shows the tree the API returns', async () => {
    const tree = sampleCategoryTree();
    api.listCategories.mockResolvedValue(tree);
    // The saved tree, with a category someone else added meanwhile.
    const saved = [tree[0], tree[1], tree[2], tree[4], tree[5], tree[3]].map((category) =>
      category === undefined ? sampleCategory() : category,
    );
    saved.push(sampleCategory({ id: 'arcade', name: 'Arcade', sortOrder: 3 }));
    api.reorderCategories.mockResolvedValue(saved);
    const user = renderScreen();
    await screen.findByRole('list', { name: 'Categories' });

    await pickFromMenu(user, 'Puzzle', 'Move down');

    await waitFor(() => {
      expect(toastMessages('success')).toEqual(['Order saved']);
    });
    expect(api.updateCategory).not.toHaveBeenCalled();
    expect(api.reorderCategories).toHaveBeenCalledWith({
      parentId: null,
      orderedIds: ['action', 'racing', 'puzzle'],
    });
    await waitFor(() => {
      expect(rows()).toEqual([
        'Action',
        '-Shooter',
        '-Platform',
        'Racing',
        '-Cars',
        'Puzzle',
        'Arcade',
      ]);
    });
    expect(api.listCategories).toHaveBeenCalledTimes(1);
  });

  it('moves a category to a new parent: the parent first, with the loaded updatedAt, then the order', async () => {
    const tree = sampleCategoryTree();
    api.listCategories.mockResolvedValue(tree);
    const calls: string[] = [];
    api.updateCategory.mockImplementation((id, body) => {
      calls.push(`PATCH ${id}`);
      return Promise.resolve(withChange(id, { parentId: body.parentId ?? null, depth: 2 }));
    });
    api.reorderCategories.mockImplementation((body) => {
      calls.push(`PUT ${body.parentId ?? 'top'}`);
      return Promise.resolve(tree);
    });
    const user = renderScreen();
    await screen.findByRole('list', { name: 'Categories' });

    screen.getByRole('button', { name: 'Move Puzzle' }).focus();
    await user.keyboard(' {ArrowRight} ');

    await waitFor(() => {
      expect(toastMessages('success')).toEqual(['Order saved']);
    });
    expect(calls).toEqual(['PATCH puzzle', 'PUT action']);
    expect(api.updateCategory).toHaveBeenCalledWith('puzzle', {
      parentId: 'action',
      updatedAt: '2026-11-02T10:00:00.000Z',
    });
    expect(api.reorderCategories).toHaveBeenCalledWith({
      parentId: 'action',
      orderedIds: ['shooter', 'platform', 'puzzle'],
    });
  });

  it('snaps back and loads the tree again when the order fails after the parent was saved', async () => {
    const tree = sampleCategoryTree();
    api.listCategories.mockResolvedValue(tree);
    api.updateCategory.mockResolvedValue(withChange('puzzle', { parentId: 'action', depth: 2 }));
    api.reorderCategories.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-2' }),
    );
    const user = renderScreen();
    await screen.findByRole('list', { name: 'Categories' });

    screen.getByRole('button', { name: 'Move Puzzle' }).focus();
    await user.keyboard(' {ArrowRight} ');

    await waitFor(() => {
      expect(toastMessages('error')).toHaveLength(1);
    });
    expect(toastMessages('success')).toEqual([]);
    await waitFor(() => {
      expect(api.listCategories).toHaveBeenCalledTimes(2);
    });
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', 'Puzzle', 'Racing', '-Cars']);
  });

  it('does not save the order when the new parent is refused', async () => {
    api.listCategories.mockResolvedValue(sampleCategoryTree());
    api.updateCategory.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'STALE_UPDATE',
        message: 'Someone else changed this category.',
        requestId: 'req-3',
      }),
    );
    const user = renderScreen();
    await screen.findByRole('list', { name: 'Categories' });

    screen.getByRole('button', { name: 'Move Puzzle' }).focus();
    await user.keyboard(' {ArrowRight} ');

    await waitFor(() => {
      expect(toastMessages('error')).toHaveLength(1);
    });
    expect(api.reorderCategories).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(api.listCategories).toHaveBeenCalledTimes(2);
    });
    expect(rows()).toEqual(['Action', '-Shooter', '-Platform', 'Puzzle', 'Racing', '-Cars']);
  });

  it('offers the moves in the row menu, only where the row can go', async () => {
    const tree = sampleCategoryTree();
    api.listCategories.mockResolvedValue(tree);
    api.updateCategory.mockResolvedValue(withChange('racing', { parentId: 'puzzle', depth: 2 }));
    api.reorderCategories.mockResolvedValue(tree);
    const user = renderScreen();
    await screen.findByRole('list', { name: 'Categories' });

    await user.click(screen.getByRole('button', { name: 'Actions for Action' }));
    const first = await screen.findByRole('menu');
    const items = within(first).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Edit',
      'Hide',
      'Stop featuring',
      'Move down',
      'Merge into another category…',
      'Delete…',
    ]);
    expect(items[0]?.getAttribute('href')).toBe('/categories/action');
    // Merge and delete come last, after a divider, in the danger colour.
    expect(items.slice(-2).map((item) => item.classList.contains('text-danger'))).toEqual([
      true,
      true,
    ]);
    expect(items[3]?.classList.contains('text-danger')).toBe(false);
    await user.keyboard('{Escape}');

    await pickFromMenu(user, 'Racing', 'Move under the category above');
    await waitFor(() => {
      expect(api.reorderCategories).toHaveBeenCalledWith({
        parentId: 'puzzle',
        orderedIds: ['racing'],
      });
    });
    expect(api.updateCategory).toHaveBeenCalledWith('racing', {
      parentId: 'puzzle',
      updatedAt: '2026-11-02T10:00:00.000Z',
    });
  });
});

describe('the categories tree: show, hide and feature', () => {
  it('hides a visible category and shows a hidden one, with the loaded updatedAt', async () => {
    api.listCategories.mockResolvedValue(sampleCategoryTree());
    api.updateCategory.mockImplementation((id, body) =>
      Promise.resolve(
        withChange(id, body.isVisible === undefined ? {} : { isVisible: body.isVisible }),
      ),
    );
    const user = renderScreen();
    await screen.findByRole('list', { name: 'Categories' });

    await pickFromMenu(user, 'Racing', 'Hide');
    expect(await screen.findByText('Racing is hidden from the website')).toBeDefined();
    expect(api.updateCategory).toHaveBeenCalledWith('racing', {
      isVisible: false,
      updatedAt: '2026-11-02T10:00:00.000Z',
    });
    expect(within(rowOf('Racing')).getByText('Hidden')).toBeDefined();

    await pickFromMenu(user, 'Puzzle', 'Show');
    expect(await screen.findByText('Puzzle is shown on the website')).toBeDefined();
    expect(api.updateCategory).toHaveBeenLastCalledWith('puzzle', {
      isVisible: true,
      updatedAt: '2026-11-02T10:00:00.000Z',
    });
    expect(within(rowOf('Puzzle')).getByText('Visible')).toBeDefined();
    expect(api.listCategories).toHaveBeenCalledTimes(1);
  });

  it('features a category and stops featuring one', async () => {
    api.listCategories.mockResolvedValue(sampleCategoryTree());
    api.updateCategory.mockImplementation((id, body) =>
      Promise.resolve(
        withChange(id, body.isFeatured === undefined ? {} : { isFeatured: body.isFeatured }),
      ),
    );
    const user = renderScreen();
    await screen.findByRole('list', { name: 'Categories' });

    await pickFromMenu(user, 'Racing', 'Feature');
    expect(await screen.findByText('Racing is featured')).toBeDefined();
    expect(api.updateCategory).toHaveBeenCalledWith('racing', {
      isFeatured: true,
      updatedAt: '2026-11-02T10:00:00.000Z',
    });
    expect(within(rowOf('Racing')).getByText('Featured')).toBeDefined();

    await pickFromMenu(user, 'Action', 'Stop featuring');
    expect(await screen.findByText('Action is no longer featured')).toBeDefined();
    expect(within(rowOf('Action')).queryByText('Featured')).toBeNull();
  });

  it('reports a refused change and loads the tree again', async () => {
    api.listCategories.mockResolvedValue(sampleCategoryTree());
    api.updateCategory.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'STALE_UPDATE',
        message: 'Someone else changed this category.',
        requestId: 'req-4',
      }),
    );
    const user = renderScreen();
    await screen.findByRole('list', { name: 'Categories' });

    await pickFromMenu(user, 'Racing', 'Hide');
    await waitFor(() => {
      expect(toastMessages('error')).toEqual(['Someone else changed this category.']);
    });
    await waitFor(() => {
      expect(api.listCategories).toHaveBeenCalledTimes(2);
    });
    expect(within(rowOf('Racing')).getByText('Visible')).toBeDefined();
  });
});

describe('gamesCountText', () => {
  it('counts every game, and the published ones when they differ', () => {
    expect(gamesCountText(sampleCategory({ gamesCount: 0, allGamesCount: 0 }))).toBe('0 games');
    expect(gamesCountText(sampleCategory({ gamesCount: 1, allGamesCount: 1 }))).toBe('1 game');
    expect(gamesCountText(sampleCategory({ gamesCount: 0, allGamesCount: 1 }))).toBe(
      '1 game, 0 published',
    );
    expect(gamesCountText(sampleCategory({ gamesCount: 2, allGamesCount: 5 }))).toBe(
      '5 games, 2 published',
    );
  });
});
