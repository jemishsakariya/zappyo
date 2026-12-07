import { screen, waitFor, within } from '@testing-library/react';
import type { AdminCategory, MergeCategoryBody } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleCategory, sampleCategoryTree } from '@/test/category-samples';
import { memoryRouter } from '@/test/memory-router';
import { createQueryClient } from '@/services/query-client';

import { categoryKeys } from '../api/categories.queries';
import { CategoriesScreen } from './categories-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listCategories: vi.fn<() => Promise<AdminCategory[]>>(),
  updateCategory: vi.fn(),
  reorderCategories: vi.fn(),
  deleteCategory: vi.fn<(id: string, targetCategoryId: string | null) => Promise<void>>(),
  mergeCategory: vi.fn<(id: string, body: MergeCategoryBody) => Promise<AdminCategory>>(),
}));
vi.mock('../api/categories.api', () => api);

/*
 * The sample tree: Action (12 games; Shooter with 1 game, Platform), Puzzle (3 games), Racing (Cars).
 */

function renderScreen(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<CategoriesScreen />, { permissions: ['categories.manage'] });
}

/** Opens a row's menu and picks an action; returns the dialog it opens. */
async function open(
  user: ReturnType<typeof renderInPanel>,
  name: string,
  action: 'Merge into another category…' | 'Delete…',
): Promise<HTMLElement> {
  await screen.findByRole('list', { name: 'Categories' });
  await user.click(screen.getByRole('button', { name: `Actions for ${name}` }));
  await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: action }));
  return screen.findByRole('alertdialog');
}

function optionLabels(select: HTMLElement): string[] {
  return within(select)
    .getAllByRole('option')
    .map((option) => option.textContent ?? '');
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

beforeEach(() => {
  memoryRouter.reset('/categories');
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.listCategories.mockResolvedValue(sampleCategoryTree());
});

describe('deleting a category', () => {
  it('asks first, deletes one without games, and loads the tree again', async () => {
    api.deleteCategory.mockResolvedValue(undefined);
    const user = renderScreen();
    const dialog = await open(user, 'Platform', 'Delete…');
    expect(within(dialog).getByRole('heading', { name: 'Delete "Platform"?' })).toBeDefined();
    expect(
      within(dialog).getByText(
        '"Platform" is removed from the panel and the website. This cannot be undone.',
      ),
    ).toBeDefined();
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    const calls = api.listCategories.mock.calls.length;

    await user.click(within(dialog).getByRole('button', { name: 'Delete category' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(api.deleteCategory).toHaveBeenCalledWith('platform', null);
    expect(api.listCategories.mock.calls.length).toBeGreaterThan(calls);
    expect(successToasts()).toEqual(['Platform deleted']);
  });

  it('asks where the games of a category go, and sends that category', async () => {
    api.deleteCategory.mockResolvedValue(undefined);
    const user = renderScreen();
    const dialog = await open(user, 'Puzzle', 'Delete…');
    expect(
      within(dialog).getByText(
        '"Puzzle" is removed from the panel and the website, and its 3 games move to the category you choose. This cannot be undone.',
      ),
    ).toBeDefined();
    const target = within(dialog).getByLabelText('Move its games to (required)');
    expect(optionLabels(target)).toEqual([
      'Choose a category',
      'Action',
      'Action / Shooter',
      'Action / Platform',
      'Racing',
      'Racing / Cars',
    ]);
    const confirm = within(dialog).getByRole('button', { name: 'Delete category' });
    expect(confirm).toHaveProperty('disabled', true);

    await user.selectOptions(target, 'Racing');
    expect(confirm).toHaveProperty('disabled', false);
    await user.click(confirm);
    await waitFor(() => {
      expect(api.deleteCategory).toHaveBeenCalledWith('puzzle', 'racing');
    });
    expect(await screen.findByText('Puzzle deleted; its games moved to Racing')).toBeDefined();
  });

  it('says that a category with subcategories cannot be deleted yet', async () => {
    const user = renderScreen();
    // Racing has no games, so only its subcategory keeps it.
    const dialog = await open(user, 'Racing', 'Delete…');
    expect(
      within(dialog).getByText(
        '"Racing" has 1 subcategory. Move it to another category or delete it first.',
      ),
    ).toBeDefined();
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Delete category' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('asks for no receiving category while subcategories block the delete', async () => {
    const user = renderScreen();
    // Action has games too, but its subcategories come first.
    const dialog = await open(user, 'Action', 'Delete…');
    expect(
      within(dialog).getByText(
        '"Action" has 2 subcategories. Move them to another category or delete them first.',
      ),
    ).toBeDefined();
    expect(within(dialog).queryByRole('combobox')).toBeNull();
  });

  it('asks where even a single game goes', async () => {
    const user = renderScreen();
    const dialog = await open(user, 'Shooter', 'Delete…');
    expect(within(dialog).getByText(/its 1 game move to the category you choose/u)).toBeDefined();
    expect(within(dialog).getByLabelText('Move its games to (required)')).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Delete category' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('forgets the deleted category, and puts focus on the page heading', async () => {
    api.deleteCategory.mockResolvedValue(undefined);
    const client = createQueryClient();
    client.setQueryData(categoryKeys.detail('platform'), sampleCategory({ id: 'platform' }));
    const user = renderInPanel(<CategoriesScreen />, {
      permissions: ['categories.manage'],
      client,
    });
    const dialog = await open(user, 'Platform', 'Delete…');
    // The tree without Platform, as the API gives it after the delete.
    api.listCategories.mockResolvedValue(
      sampleCategoryTree().filter((category) => category.id !== 'platform'),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Delete category' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(client.getQueryData(categoryKeys.detail('platform'))).toBeUndefined();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Move Platform' })).toBeNull();
    });
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'Categories' }),
    );
  });

  it('shows the reason when the API refuses, and the tree it reloads', async () => {
    // Someone added games to Platform meanwhile.
    api.deleteCategory.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'CATEGORY_HAS_GAMES',
        message: 'This category has games. Choose a category to move them to.',
        requestId: 'req-7',
        details: { gamesCount: 2 },
      }),
    );
    const user = renderScreen();
    const dialog = await open(user, 'Platform', 'Delete…');
    api.listCategories.mockResolvedValue(
      sampleCategoryTree().map((category) =>
        category.id === 'platform' ? { ...category, gamesCount: 2, allGamesCount: 2 } : category,
      ),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Delete category' }));

    expect(
      await within(dialog).findByText(
        'This category has games. Choose a category to move them to.',
      ),
    ).toBeDefined();
    // The reloaded tree has the games, so the dialog now asks where they go.
    expect(await within(dialog).findByLabelText('Move its games to (required)')).toBeDefined();
    expect(within(dialog).getByText(/its 2 games move to the category you choose/u)).toBeDefined();
  });

  it('gives focus back to the row menu button on Cancel', async () => {
    const user = renderScreen();
    const dialog = await open(user, 'Platform', 'Delete…');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Actions for Platform' }),
    );
    expect(api.deleteCategory).not.toHaveBeenCalled();
  });
});

describe('merging a category', () => {
  it('shows what will move, needs the name typed, and merges', async () => {
    api.mergeCategory.mockResolvedValue(sampleCategory({ id: 'shooter', name: 'Shooter' }));
    const user = renderScreen();
    const dialog = await open(user, 'Puzzle', 'Merge into another category…');
    expect(
      within(dialog).getByRole('heading', { name: 'Merge "Puzzle" into another category?' }),
    ).toBeDefined();
    const confirm = within(dialog).getByRole('button', { name: 'Merge categories' });
    expect(confirm).toHaveProperty('disabled', true);

    await user.selectOptions(
      within(dialog).getByLabelText('Merge into (required)'),
      'Action / Shooter',
    );
    expect(
      within(dialog).getByText(
        '3 games move to "Shooter" (a game already there is kept once). "Puzzle" is deleted.',
      ),
    ).toBeDefined();
    // The target alone is not enough: the name must be typed.
    expect(confirm).toHaveProperty('disabled', true);
    await user.type(within(dialog).getByLabelText('Type "Puzzle" to confirm'), 'Puzzle');
    expect(confirm).toHaveProperty('disabled', false);
    await user.click(confirm);

    await waitFor(() => {
      expect(api.mergeCategory).toHaveBeenCalledWith('puzzle', { targetCategoryId: 'shooter' });
    });
    expect(await screen.findByText('Puzzle merged into Shooter')).toBeDefined();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('keeps the target in the cache and forgets the merged category', async () => {
    const shooter = sampleCategory({ id: 'shooter', name: 'Shooter', allGamesCount: 4 });
    api.mergeCategory.mockResolvedValue(shooter);
    const client = createQueryClient();
    client.setQueryData(categoryKeys.detail('puzzle'), sampleCategory({ id: 'puzzle' }));
    const user = renderInPanel(<CategoriesScreen />, {
      permissions: ['categories.manage'],
      client,
    });
    const dialog = await open(user, 'Puzzle', 'Merge into another category…');
    await user.selectOptions(
      within(dialog).getByLabelText('Merge into (required)'),
      'Action / Shooter',
    );
    await user.type(within(dialog).getByLabelText('Type "Puzzle" to confirm'), 'Puzzle');
    await user.click(within(dialog).getByRole('button', { name: 'Merge categories' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(client.getQueryData(categoryKeys.detail('puzzle'))).toBeUndefined();
    expect(client.getQueryData(categoryKeys.detail('shooter'))).toEqual(shooter);
  });

  it('turns blocked when the reloaded tree shows a new subcategory', async () => {
    api.mergeCategory.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'CATEGORY_HAS_CHILDREN',
        message: 'This category has subcategories. Move or delete them first.',
        requestId: 'req-8',
      }),
    );
    const user = renderScreen();
    const dialog = await open(user, 'Puzzle', 'Merge into another category…');
    await user.selectOptions(within(dialog).getByLabelText('Merge into (required)'), 'Racing');
    await user.type(within(dialog).getByLabelText('Type "Puzzle" to confirm'), 'Puzzle');
    // Someone put a subcategory under Puzzle meanwhile.
    api.listCategories.mockResolvedValue([
      ...sampleCategoryTree(),
      sampleCategory({ id: 'logic', name: 'Logic', parentId: 'puzzle', depth: 2 }),
    ]);
    await user.click(within(dialog).getByRole('button', { name: 'Merge categories' }));

    expect(
      await within(dialog).findByText(
        '"Puzzle" has 1 subcategory. Move it to another category or delete it first.',
      ),
    ).toBeDefined();
    expect(within(dialog).getByRole('button', { name: 'Merge categories' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(api.mergeCategory).toHaveBeenCalledTimes(1);
  });

  it('says when the category has no games to move', async () => {
    const user = renderScreen();
    const dialog = await open(user, 'Cars', 'Merge into another category…');
    await user.selectOptions(within(dialog).getByLabelText('Merge into (required)'), 'Puzzle');
    expect(
      within(dialog).getByText('"Cars" has no games. It is deleted, and "Puzzle" stays as it is.'),
    ).toBeDefined();
  });

  it('says that a category with subcategories cannot be merged yet', async () => {
    const user = renderScreen();
    const dialog = await open(user, 'Racing', 'Merge into another category…');
    expect(
      within(dialog).getByText(
        '"Racing" has 1 subcategory. Move it to another category or delete it first.',
      ),
    ).toBeDefined();
    expect(within(dialog).queryByRole('combobox')).toBeNull();
    expect(within(dialog).queryByLabelText('Type "Racing" to confirm')).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Merge categories' })).toHaveProperty(
      'disabled',
      true,
    );
  });
});
