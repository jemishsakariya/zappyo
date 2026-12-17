import { cleanup, screen, waitFor, within } from '@testing-library/react';
import type {
  AdminCategory,
  AdminGame,
  AdminGameListItem,
  BulkGameResult,
  BulkGamesBody,
  ListGamesQuery,
  PermissionKey,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type * as Catalogue from '@/components/pickers/catalogue';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleCategory } from '@/test/category-samples';
import {
  gamePage,
  RACING_CATEGORY_ID,
  sampleAdminGame,
  sampleGame,
  sampleGames,
} from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GamesScreen } from './games-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listGames: vi.fn<(params: ListGamesQuery) => Promise<ListResult<AdminGameListItem>>>(),
  listGameCategories: vi.fn<() => Promise<AdminCategory[]>>(),
  runBulkGames: vi.fn<(body: BulkGamesBody) => Promise<BulkGameResult[]>>(),
  orderGames: vi.fn<(ids: readonly string[]) => Promise<void>>(),
  duplicateGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  moveGameToBin: vi.fn<(gameId: string) => Promise<void>>(),
  restoreGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
}));
vi.mock('../api/games.api', () => api);

const catalogue = vi.hoisted(() => ({ readCategoryTree: vi.fn<() => Promise<AdminCategory[]>>() }));
vi.mock('@/components/pickers/catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  readCategoryTree: catalogue.readCategoryTree,
}));

const RACING_ID = RACING_CATEGORY_ID;
const KARTS_ID = '01900000-0000-7000-8000-0000000000a2';

/** The games the mocked API holds. */
let stored: AdminGameListItem[] = [];

const EVERYTHING: PermissionKey[] = ['games.view', 'games.edit', 'games.publish', 'games.delete'];

function renderScreen(permissions: PermissionKey[] = EVERYTHING): ReturnType<typeof renderInPanel> {
  return renderInPanel(<GamesScreen />, { permissions });
}

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-9' });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

/** The table row of a game. */
async function rowOf(title: string): Promise<HTMLElement> {
  const link = await screen.findByRole('link', { name: title });
  const row = link.closest('tr');
  if (row === null) {
    throw new Error(`No row for ${title}.`);
  }
  return row;
}

/** Selects games and returns the bulk bar. */
async function select(
  user: ReturnType<typeof renderInPanel>,
  titles: readonly string[],
): Promise<HTMLElement> {
  await rowOf(titles[0] ?? '');
  for (const title of titles) {
    await user.click(screen.getByRole('checkbox', { name: `Select ${title}` }));
  }
  return screen.getByRole('region', { name: 'Bulk actions' });
}

function ok(gameId: string): BulkGameResult {
  return { gameId, isSuccess: true, error: null };
}

beforeEach(() => {
  memoryRouter.reset('/games');
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  stored = sampleGames();
  api.listGames.mockImplementation((params) => Promise.resolve(gamePage(stored, params)));
  const tree = [
    sampleCategory({ id: RACING_ID, name: 'Racing' }),
    sampleCategory({ id: KARTS_ID, name: 'Karts', parentId: RACING_ID, depth: 2 }),
  ];
  api.listGameCategories.mockResolvedValue(tree);
  catalogue.readCategoryTree.mockReset().mockResolvedValue(tree);
});

describe('the game table', () => {
  it('shows a loading state, then each game with its type, category, builds and plays', async () => {
    let answer: (page: ListResult<AdminGameListItem>) => void = () => undefined;
    api.listGames.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderScreen();
    expect(screen.getByText('Loading the games').getAttribute('role')).toBe('status');
    // Newest change first, until the admin sorts.
    expect(api.listGames.mock.calls[0]?.[0]).toMatchObject({ page: 1, sort: '-updatedAt' });

    answer(gamePage(stored, { page: 1, pageSize: 24, sort: '-updatedAt', deleted: 'exclude' }));
    const racing = await rowOf('Car Racing');
    expect(screen.getByRole('link', { name: 'Car Racing' }).getAttribute('href')).toBe(
      '/games/car-racing',
    );
    for (const text of [
      '/car-racing',
      'Published',
      'Unity WebGL',
      'Racing',
      'Fast Studio',
      'Version 3',
      'Ready',
      '1,204 plays',
    ]) {
      expect(within(racing).getByText(text)).toBeDefined();
    }
    const icon = racing.querySelector('img');
    expect(icon?.getAttribute('src')).toBe('https://assets.example.test/icons/car-racing.webp');
    // Decorative: the title names the game.
    expect(icon?.getAttribute('alt')).toBe('');
    // Created and updated dates.
    expect(within(racing).getByText('1 Nov 2026').getAttribute('dateTime')).toBe(
      '2026-11-01T10:00:00.000Z',
    );
    expect(within(racing).getByText('2 Nov 2026')).toBeDefined();
    const puzzle = await rowOf('Puzzle Box');
    for (const text of ['Draft', 'Failed', '1 play']) {
      expect(within(puzzle).getByText(text)).toBeDefined();
    }
    // No type and no developer yet; no category and no active build.
    expect(within(puzzle).getAllByText('Not set')).toHaveLength(2);
    expect(within(puzzle).getAllByText('None')).toHaveLength(2);
    expect(puzzle.querySelector('img')).toBeNull();
    const space = await rowOf('Space Run');
    expect(within(space).getByText('Hidden')).toBeDefined();
    expect(within(space).getByText('Disabled')).toBeDefined();
    expect(within(space).getByText('No builds')).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    api.listGames.mockRejectedValue(apiError(500, 'INTERNAL_ERROR', 'Down.'));
    renderScreen();
    expect(await screen.findByText('We could not load the games')).toBeDefined();
    expect(screen.getByText(/req-9/)).toBeDefined();
  });

  it('shows the empty state when there are no games, with New game for an admin who may create', async () => {
    stored = [];
    renderScreen([...EVERYTHING, 'games.create']);
    expect(await screen.findByText('No games yet')).toBeDefined();
    const links = screen.getAllByRole('link', { name: 'New game' });
    // The page header's and the empty state's.
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.getAttribute('href')).toBe('/games/new');
    }
  });

  it('offers New game only to an admin who may create games', async () => {
    renderScreen();
    await rowOf('Car Racing');
    expect(screen.queryByRole('link', { name: 'New game' })).toBeNull();
  });

  it('filters by status, type, category (by its path) and newest build, shown as chips', async () => {
    memoryRouter.reset(`/games?status=PUBLISHED&categoryId=${RACING_ID}`);
    const user = renderScreen();
    await rowOf('Car Racing');
    expect(screen.queryByRole('link', { name: 'Puzzle Box' })).toBeNull();
    expect(api.listGames).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'PUBLISHED', categoryId: RACING_ID }),
      expect.anything(),
    );
    expect(await screen.findByRole('button', { name: 'Remove Status: Published' })).toBeDefined();
    expect(await screen.findByRole('button', { name: `Remove Category: Racing` })).toBeDefined();

    const category = screen.getByLabelText('Category');
    expect(
      within(category)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(expect.arrayContaining(['Racing', 'Racing / Karts']));
    const type = screen.getByLabelText('Type');
    expect(within(type).getByRole('option', { name: 'External URL' })).toBeDefined();
    const build = screen.getByLabelText('Newest build');
    expect(within(build).getByRole('option', { name: 'Failed' })).toBeDefined();
    // The next page is held back: the rows already shown stay while it loads.
    let answer: (page: ListResult<AdminGameListItem>) => void = () => undefined;
    api.listGames.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await user.selectOptions(build, 'Failed');
    await waitFor(() => {
      expect(memoryRouter.current()).toContain('buildStatus=FAILED');
    });
    await waitFor(() => {
      expect(api.listGames).toHaveBeenLastCalledWith(
        expect.objectContaining({ buildStatus: 'FAILED' }),
        expect.anything(),
      );
    });
    expect(screen.queryByText('Loading the games')).toBeNull();
    expect(screen.getByRole('link', { name: 'Car Racing' })).toBeDefined();
    answer(gamePage([], { page: 1, pageSize: 24, sort: '-updatedAt', deleted: 'exclude' }));
    expect(await screen.findByText('No games match these filters')).toBeDefined();
  });

  it('flags an external game whose address keeps failing, and filters to those games', async () => {
    stored = [
      ...sampleGames(),
      sampleGame({ id: 'gone-game', title: 'Gone Game', externalCheckFailures: 4 }),
    ];
    const user = renderScreen();
    const gone = await rowOf('Gone Game');
    expect(within(gone).getByText('Address failing 4 days')).toBeDefined();
    const racing = await rowOf('Car Racing');
    expect(within(racing).queryByText(/Address failing/)).toBeNull();
    const check = screen.getByLabelText('Address check');
    await user.selectOptions(check, 'true');
    await waitFor(() => {
      expect(memoryRouter.current()).toContain('externalCheckFailing=true');
    });
    await waitFor(() => {
      expect(api.listGames).toHaveBeenLastCalledWith(
        expect.objectContaining({ externalCheckFailing: 'true' }),
        expect.anything(),
      );
    });
    expect(
      await screen.findByRole('button', { name: 'Remove Address check: Address failing' }),
    ).toBeDefined();
  });

  it('sorts by plays, most first, and by title', async () => {
    const user = renderScreen();
    await rowOf('Car Racing');
    await user.click(screen.getByRole('button', { name: /Plays/ }));
    await waitFor(() => {
      expect(memoryRouter.current()).toContain('sort=-playsCount');
    });
    await user.click(screen.getByRole('button', { name: /Title/ }));
    await waitFor(() => {
      expect(memoryRouter.current()).toContain('sort=title');
    });
  });

  it('offers the category filter only once the categories load', async () => {
    api.listGameCategories.mockRejectedValue(apiError(403, 'FORBIDDEN', 'No.'));
    renderScreen();
    await rowOf('Car Racing');
    expect(screen.getByLabelText('Status')).toBeDefined();
    expect(screen.queryByLabelText('Category')).toBeNull();
  });

  it('opens a game from its row menu', async () => {
    const user = renderScreen();
    await rowOf('Puzzle Box');
    await user.click(screen.getByRole('button', { name: 'Actions for Puzzle Box' }));
    const open = within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Open' });
    expect(open.getAttribute('href')).toBe('/games/puzzle-box');
  });
});

describe('the row menu and the bin', () => {
  async function openMenu(user: ReturnType<typeof renderInPanel>, title: string) {
    await rowOf(title);
    await user.click(screen.getByRole('button', { name: `Actions for ${title}` }));
    return screen.findByRole('menu');
  }

  function menuLabels(menu: HTMLElement): string[] {
    return within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent);
  }

  it('offers Move to bin and the Bin link with games.delete', async () => {
    const deleter = renderScreen(['games.view', 'games.delete']);
    await rowOf('Puzzle Box');
    expect(screen.getByRole('link', { name: 'Bin' }).getAttribute('href')).toBe('/games/trash');
    expect(menuLabels(await openMenu(deleter, 'Puzzle Box'))).toEqual(['Open', 'Move to bin']);
  });

  it('offers Duplicate with games.create, and no bin without games.delete', async () => {
    const creator = renderScreen(['games.view', 'games.create']);
    await rowOf('Puzzle Box');
    expect(screen.queryByRole('link', { name: 'Bin' })).toBeNull();
    expect(menuLabels(await openMenu(creator, 'Puzzle Box'))).toEqual(['Open', 'Duplicate']);
  });

  it('copies a game and opens the copy', async () => {
    api.duplicateGame.mockResolvedValue(
      sampleAdminGame({ id: 'puzzle-copy', title: 'Puzzle Box (copy)' }),
    );
    const user = renderScreen(['games.view', 'games.create']);
    await user.click(
      within(await openMenu(user, 'Puzzle Box')).getByRole('menuitem', { name: 'Duplicate' }),
    );
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/games/puzzle-copy');
    });
    expect(api.duplicateGame).toHaveBeenCalledWith('puzzle-box');
    expect(successToasts()).toEqual(["Copy created: 'Puzzle Box (copy)'"]);
  });

  it('asks before moving a game to the bin, and Undo brings it back', async () => {
    const puzzle = stored.find((game) => game.id === 'puzzle-box');
    api.moveGameToBin.mockImplementation((gameId) => {
      stored = stored.filter((game) => game.id !== gameId);
      return Promise.resolve();
    });
    api.restoreGame.mockImplementation(() => {
      stored = puzzle === undefined ? stored : [...stored, puzzle];
      return Promise.resolve(sampleAdminGame({ id: 'puzzle-box', title: 'Puzzle Box' }));
    });
    const user = renderScreen();
    await user.click(
      within(await openMenu(user, 'Puzzle Box')).getByRole('menuitem', { name: 'Move to bin' }),
    );
    const dialog = await screen.findByRole('alertdialog', {
      name: "Move 'Puzzle Box' to the bin?",
    });
    expect(
      within(dialog).getByText('It leaves the website at once. You can restore it from the bin.'),
    ).toBeDefined();
    expect(api.moveGameToBin).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Move to bin' }));

    await waitFor(() => {
      expect(successToasts()).toEqual(["'Puzzle Box' moved to the bin"]);
    });
    expect(api.moveGameToBin).toHaveBeenCalledWith('puzzle-box');
    // The table loads again without the game.
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Puzzle Box' })).toBeNull();
    });
    const moved = currentToasts().find((item) => item.kind === 'success');
    const undo = moved?.kind === 'success' ? moved.action : null;
    expect(undo?.label).toBe('Undo');
    expect(api.restoreGame).not.toHaveBeenCalled();
    undo?.onAction();
    await waitFor(() => {
      expect(successToasts()).toContain("'Puzzle Box' restored");
    });
    expect(api.restoreGame).toHaveBeenCalledWith('puzzle-box');
    expect(await screen.findByRole('link', { name: 'Puzzle Box' })).toBeDefined();
  });

  it('says why Undo failed when the game cannot come back', async () => {
    api.moveGameToBin.mockResolvedValue(undefined);
    api.restoreGame.mockRejectedValue(
      apiError(
        409,
        'SLUG_TAKEN',
        'Another game now uses this slug. Change that game’s slug first.',
      ),
    );
    const user = renderScreen();
    await user.click(
      within(await openMenu(user, 'Puzzle Box')).getByRole('menuitem', { name: 'Move to bin' }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Move to bin' }),
    );
    await waitFor(() => {
      expect(successToasts()).toHaveLength(1);
    });
    const moved = currentToasts().find((item) => item.kind === 'success');
    if (moved?.kind === 'success') {
      moved.action?.onAction();
    }
    await waitFor(() => {
      expect(currentToasts().some((item) => item.kind === 'error')).toBe(true);
    });
    expect(currentToasts().find((item) => item.kind === 'error')?.message).toBe(
      'Another game now uses this slug. Change that game’s slug first.',
    );
  });
});

describe('bulk actions', () => {
  it('shows publish, hide and archive to an admin who may publish, but not delete', async () => {
    const user = renderScreen(['games.view', 'games.publish']);
    const bar = await select(user, ['Car Racing']);
    expect(
      within(bar)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(expect.arrayContaining(['Publish', 'Hide', 'Archive']));
    expect(within(bar).queryByRole('button', { name: 'Delete' })).toBeNull();
    // Archive is in the danger colour; publish and hide are not.
    expect(within(bar).getByRole('button', { name: 'Archive' }).className).toContain('bg-danger');
    for (const label of ['Publish', 'Hide']) {
      expect(within(bar).getByRole('button', { name: label }).className).not.toContain('bg-danger');
    }
  });

  it('shows only delete to an admin who may delete but not publish', async () => {
    const user = renderScreen(['games.view', 'games.delete']);
    const bar = await select(user, ['Car Racing']);
    expect(within(bar).getByRole('button', { name: 'Delete' })).toBeDefined();
    for (const label of ['Publish', 'Hide', 'Archive']) {
      expect(within(bar).queryByRole('button', { name: label })).toBeNull();
    }
  });

  it('offers no selection to an admin who may only look', async () => {
    renderScreen(['games.view']);
    await rowOf('Car Racing');
    expect(screen.queryByRole('checkbox', { name: 'Select Car Racing' })).toBeNull();
  });

  it('asks first, runs the action on the chosen games, and says how many were done', async () => {
    api.runBulkGames.mockImplementation((body) => Promise.resolve(body.gameIds.map(ok)));
    const user = renderScreen();
    const bar = await select(user, ['Car Racing', 'Space Run']);
    await user.click(within(bar).getByRole('button', { name: 'Hide' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Hide 2 games?' });
    const calls = api.listGames.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Hide 2 games' }));

    await waitFor(() => {
      expect(successToasts()).toEqual(['2 games hidden']);
    });
    expect(api.runBulkGames).toHaveBeenCalledWith({
      action: 'UNPUBLISH',
      gameIds: ['car-racing', 'space-run'],
    });
    await waitFor(() => {
      expect(api.listGames.mock.calls.length).toBeGreaterThan(calls);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lists each refused game with its reason, and what a game not ready is missing', async () => {
    api.runBulkGames.mockResolvedValue([
      ok('car-racing'),
      {
        gameId: 'puzzle-box',
        isSuccess: false,
        error: {
          code: 'GAME_NOT_READY',
          message: 'This game is not ready to publish.',
          details: { isReady: false, missing: ['icon', 'licenseConfirmed'] },
        },
      },
      {
        gameId: 'space-run',
        isSuccess: false,
        error: { code: 'INVALID_STATE_TRANSITION', message: 'This game is disabled.' },
      },
    ]);
    const user = renderScreen();
    const bar = await select(user, ['Car Racing', 'Puzzle Box', 'Space Run']);
    await user.click(within(bar).getByRole('button', { name: 'Publish' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Publish 3 games?' });
    await user.click(within(confirm).getByRole('button', { name: 'Publish 3 games' }));

    const results = await screen.findByRole('dialog', { name: '1 of 3 games published' });
    expect(within(results).getByText('These games were not published:')).toBeDefined();
    const items = within(within(results).getByRole('list', { name: 'Games not changed' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(items).toEqual([
      'Puzzle BoxThis game is not ready to publish. Missing: icon, distribution rights confirmation.',
      'Space RunThis game is disabled.',
    ]);
    expect(successToasts()).toEqual([]);

    await user.click(within(results).getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Games' }));
  });

  it('asks in the danger colour before deleting, and moves the games to the bin', async () => {
    api.runBulkGames.mockImplementation((body) => {
      stored = stored.filter((game) => !body.gameIds.includes(game.id));
      return Promise.resolve(body.gameIds.map(ok));
    });
    const user = renderScreen();
    const bar = await select(user, ['Puzzle Box']);
    expect(within(bar).getByRole('button', { name: 'Delete' }).className).toContain('bg-danger');
    await user.click(within(bar).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete 1 game?' });
    const confirm = within(dialog).getByRole('button', { name: 'Delete 1 game' });
    expect(confirm.className).toContain('bg-danger');
    await user.click(confirm);
    await waitFor(() => {
      expect(successToasts()).toEqual(['1 game moved to the bin']);
    });
    expect(api.runBulkGames).toHaveBeenCalledWith({ action: 'DELETE', gameIds: ['puzzle-box'] });
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Puzzle Box' })).toBeNull();
    });
    // The bulk bar is gone with the selection: focus goes to the page heading.
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Games' }));
    });
  });
});

describe('Set category', () => {
  /** Chooses games, opens Set category and returns its dialog. */
  async function openSetCategory(
    user: ReturnType<typeof renderInPanel>,
    titles: readonly string[],
  ): Promise<HTMLElement> {
    const bar = await select(user, titles);
    await user.click(within(bar).getByRole('button', { name: 'Set category' }));
    return screen.findByRole('alertdialog', {
      name: `Set the category of ${titles.length === 1 ? '1 game' : `${titles.length} games`}`,
    });
  }

  it('is offered only to an admin who may edit games', async () => {
    let user = renderScreen(['games.view', 'games.publish']);
    let bar = await select(user, ['Car Racing']);
    expect(within(bar).queryByRole('button', { name: 'Set category' })).toBeNull();
    cleanup();
    user = renderScreen(['games.view', 'games.edit']);
    bar = await select(user, ['Car Racing']);
    expect(within(bar).getByRole('button', { name: 'Set category' }).className).not.toContain(
      'bg-danger',
    );
  });

  it('says what it does, and needs a category before it sends', async () => {
    const user = renderScreen();
    const dialog = await openSetCategory(user, ['Car Racing', 'Space Run']);
    expect(dialog.textContent).toContain(
      "The category becomes each game's primary category and is added to its categories.",
    );
    const choice = await within(dialog).findByRole('combobox', { name: 'Category' });
    expect(
      within(choice)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Choose a category…', 'Racing', 'Racing / Karts']);
    const send = within(dialog).getByRole('button', { name: 'Set category' });
    expect(send.hasAttribute('disabled')).toBe(true);
    await user.click(send);
    expect(api.runBulkGames).not.toHaveBeenCalled();
  });

  it('sends the chosen category for the chosen games and says how many were done', async () => {
    api.runBulkGames.mockImplementation((body) => Promise.resolve(body.gameIds.map(ok)));
    const user = renderScreen();
    const dialog = await openSetCategory(user, ['Car Racing', 'Space Run']);
    await user.selectOptions(
      await within(dialog).findByRole('combobox', { name: 'Category' }),
      'Racing / Karts',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Set category' }));

    await waitFor(() => {
      expect(successToasts()).toEqual(['2 games put in Racing / Karts']);
    });
    expect(api.runBulkGames).toHaveBeenCalledWith({
      action: 'SET_CATEGORY',
      gameIds: ['car-racing', 'space-run'],
      categoryId: KARTS_ID,
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    // The games are no longer chosen, and focus goes to the page heading.
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Bulk actions' })).toBeNull();
    });
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Games' }));
  });

  it('lists a game the API refused, with its reason', async () => {
    api.runBulkGames.mockResolvedValue([
      ok('car-racing'),
      {
        gameId: 'space-run',
        isSuccess: false,
        error: {
          code: 'BUSINESS_RULE_FAILED',
          message: 'This game already has 5 categories. Remove one first.',
        },
      },
    ]);
    const user = renderScreen();
    const dialog = await openSetCategory(user, ['Car Racing', 'Space Run']);
    await user.selectOptions(
      await within(dialog).findByRole('combobox', { name: 'Category' }),
      'Racing',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Set category' }));

    const results = await screen.findByRole('dialog', { name: '1 of 2 games put in Racing' });
    expect(within(results).getByText('These games were not put in Racing:')).toBeDefined();
    expect(
      within(within(results).getByRole('list', { name: 'Games not changed' })).getByRole('listitem')
        .textContent,
    ).toBe('Space RunThis game already has 5 categories. Remove one first.');
    expect(successToasts()).toEqual([]);
  });

  it('keeps the reason in the dialog when the request fails, and keeps the games chosen on Cancel', async () => {
    api.runBulkGames.mockRejectedValue(
      apiError(503, 'SERVICE_UNAVAILABLE', 'The games could not be changed right now.'),
    );
    const user = renderScreen();
    const dialog = await openSetCategory(user, ['Car Racing']);
    await user.selectOptions(
      await within(dialog).findByRole('combobox', { name: 'Category' }),
      'Racing',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Set category' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'The games could not be changed right now.',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    const bar = screen.getByRole('region', { name: 'Bulk actions' });
    expect(bar.textContent).toContain('1 selected');
    expect(document.activeElement).toBe(within(bar).getByRole('button', { name: 'Set category' }));
    expect(successToasts()).toEqual([]);
  });
});

describe('the manual order', () => {
  it('hides New game while the order is shown', async () => {
    const user = renderScreen([...EVERYTHING, 'games.create']);
    await rowOf('Car Racing');
    expect(screen.getByRole('link', { name: 'New game' })).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Change the order' }));
    expect(screen.queryByRole('link', { name: 'New game' })).toBeNull();
  });

  it('is offered only to an admin who may edit games', async () => {
    renderScreen(['games.view', 'games.publish']);
    await rowOf('Car Racing');
    expect(screen.queryByRole('button', { name: 'Change the order' })).toBeNull();
  });

  it('lists the first games by their place and saves the whole list after each move', async () => {
    api.orderGames.mockResolvedValue(undefined);
    const user = renderScreen();
    await rowOf('Car Racing');
    await user.click(screen.getByRole('button', { name: 'Change the order' }));
    // The page changed under the button: focus goes to its new heading.
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { level: 1, name: 'Game order' }),
    );
    const list = await screen.findByRole('list', { name: 'Game order' });
    expect(api.listGames).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'sortOrder', page: 1, pageSize: 100 }),
      expect.anything(),
    );
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringContaining('Car Racing'),
      expect.stringContaining('Puzzle Box'),
      expect.stringContaining('Space Run'),
    ]);
    expect(screen.getByText('Games higher in the list come first on the website.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Move Car Racing up' })).toHaveProperty(
      'disabled',
      true,
    );

    const loads = api.listGames.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Move Car Racing down' }));
    await waitFor(() => {
      expect(api.orderGames).toHaveBeenCalledWith(['puzzle-box', 'car-racing', 'space-run']);
    });
    // The order loads again from the API once saved.
    await waitFor(() => {
      expect(api.listGames.mock.calls.length).toBeGreaterThan(loads);
    });
    await waitFor(() => {
      expect(successToasts()).toEqual(['Order saved']);
    });

    await user.click(screen.getByRole('button', { name: 'Back to the table' }));
    expect(await screen.findByRole('table', { name: 'Games' })).toBeDefined();
  });

  it('shows the error state when the order cannot load, and tries again', async () => {
    const user = renderScreen();
    await rowOf('Car Racing');
    api.listGames.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR', 'Down.'));
    await user.click(screen.getByRole('button', { name: 'Change the order' }));
    expect(await screen.findByText('We could not load the games')).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Game order' })).toBeDefined();
  });

  it('says how many games it places when there are more, and snaps back when a save fails', async () => {
    stored = Array.from({ length: 101 }, (_, index) =>
      sampleGame({ id: `game-${index + 1}`, title: `Game ${index + 1}` }),
    );
    api.orderGames.mockRejectedValue(apiError(500, 'INTERNAL_ERROR', 'Down.'));
    const user = renderScreen();
    await rowOf('Game 1');
    await user.click(screen.getByRole('button', { name: 'Change the order' }));
    expect(
      await screen.findByText('The first 100 of 101 games. The others follow them.'),
    ).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Move Game 1 down' }));
    await waitFor(() => {
      expect(currentToasts().some((item) => item.kind === 'error')).toBe(true);
    });
    const list = screen.getByRole('list', { name: 'Game order' });
    await waitFor(() => {
      expect(within(list).getAllByRole('listitem')[0]?.textContent).toContain('Game 1');
    });
    expect(api.orderGames.mock.calls[0]?.[0]).toHaveLength(100);
  });
});
