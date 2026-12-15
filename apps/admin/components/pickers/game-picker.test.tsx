import { screen, within } from '@testing-library/react';
import type { AdminCategory, AdminGameListItem, PermissionKey } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleCategoryTree } from '@/test/category-samples';
import { gamePage, sampleGame } from '@/test/game-samples';

import type * as Catalogue from './catalogue';
import { GamePickerDialog, pickedFromListItem, type PickedGame } from './game-picker';

const calls = vi.hoisted(() => ({
  searchGames: vi.fn<(search: Catalogue.GameSearch) => Promise<ListResult<AdminGameListItem>>>(),
  readCategoryTree: vi.fn<() => Promise<AdminCategory[]>>(),
}));
vi.mock('./catalogue', async (importOriginal) => ({
  ...(await importOriginal<typeof Catalogue>()),
  searchGames: calls.searchGames,
  readCategoryTree: calls.readCategoryTree,
}));

/** Car Racing, Car Wash (draft) and Puzzle Box, all in Action, and 22 Racer games. */
function games(): AdminGameListItem[] {
  return [
    sampleGame({ id: 'car-racing', title: 'Car Racing', status: 'PUBLISHED' }),
    sampleGame({ id: 'car-wash', title: 'Car Wash', status: 'DRAFT' }),
    sampleGame({
      id: 'puzzle-box',
      title: 'Puzzle Box',
      status: 'PUBLISHED',
      primaryCategory: { id: 'puzzle', slug: 'puzzle', name: 'Puzzle' },
    }),
    ...Array.from({ length: 22 }, (_, index) =>
      sampleGame({
        id: `racer-${String(index + 1)}`,
        title: `Racer ${String(index + 1)}`,
        status: 'PUBLISHED',
      }),
    ),
  ];
}

/** As the API answers the picker's request: by title, twenty at most. */
function answer(search: Catalogue.GameSearch): Promise<ListResult<AdminGameListItem>> {
  return Promise.resolve(
    gamePage(games(), {
      page: 1,
      pageSize: 20,
      sort: 'title',
      deleted: 'exclude',
      ...(search.text === '' ? {} : { q: search.text }),
      ...(search.categoryId === '' ? {} : { categoryId: search.categoryId }),
      ...(search.includeDrafts ? {} : { status: 'PUBLISHED' }),
    }),
  );
}

const CAR_RACING = pickedFromListItem(
  sampleGame({ id: 'car-racing', title: 'Car Racing', status: 'PUBLISHED' }),
);

function renderPicker({
  selected = [],
  limit = 48,
  onPick = vi.fn<(games: PickedGame[]) => void>(),
  permissions = ['games.view', 'homepage.manage'],
}: {
  selected?: PickedGame[];
  limit?: number;
  onPick?: (games: PickedGame[]) => void;
  permissions?: readonly PermissionKey[];
} = {}): ReturnType<typeof renderInPanel> {
  return renderInPanel(
    <GamePickerDialog
      open
      onOpenChange={() => undefined}
      title="Choose the games"
      selected={selected}
      limit={limit}
      onPick={onPick}
    />,
    { permissions },
  );
}

function box(title: string): HTMLInputElement {
  const list = screen.getByRole('list', { name: 'Matching games' });
  const item = within(list)
    .getAllByRole('listitem')
    .find((row) => row.textContent?.includes(title));
  const checkbox = item === undefined ? null : within(item).getByRole('checkbox');
  if (!(checkbox instanceof HTMLInputElement)) {
    throw new Error(`No checkbox for ${title}.`);
  }
  return checkbox;
}

async function matchTitles(): Promise<string[]> {
  const list = await screen.findByRole('list', { name: 'Matching games' });
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.querySelector('.font-semibold')?.textContent ?? '');
}

beforeEach(() => {
  calls.searchGames.mockReset().mockImplementation(answer);
  calls.readCategoryTree.mockReset().mockResolvedValue(sampleCategoryTree());
});

describe('GamePickerDialog', () => {
  it('searches published games as the admin types, one request after a pause', async () => {
    const user = renderPicker();
    await vi.waitFor(async () => {
      expect(await matchTitles()).toHaveLength(20);
    });
    expect(
      screen.getByText('Showing the first 20 games. Search or pick a category to find others.'),
    ).toBeDefined();

    await user.type(screen.getByLabelText('Find games'), ' car ');
    await vi.waitFor(async () => {
      expect(await matchTitles()).toEqual(['Car Racing']);
    });
    expect(calls.searchGames.mock.calls.map(([search]) => search.text)).toEqual(['', 'car']);
    expect(calls.searchGames).toHaveBeenLastCalledWith(
      { text: 'car', categoryId: '', includeDrafts: false },
      expect.anything(),
    );
  });

  it('includes games that are not published, and filters by category', async () => {
    const user = renderPicker();
    await user.type(screen.getByLabelText('Find games'), 'car');
    await vi.waitFor(async () => {
      expect(await matchTitles()).toEqual(['Car Racing']);
    });
    await user.click(screen.getByLabelText('Include games that are not published'));
    await vi.waitFor(async () => {
      expect(await matchTitles()).toEqual(['Car Racing', 'Car Wash']);
    });

    await user.clear(screen.getByLabelText('Find games'));
    await screen.findByRole('option', { name: 'Puzzle' });
    await user.selectOptions(screen.getByLabelText('Category'), 'puzzle');
    await vi.waitFor(async () => {
      expect(await matchTitles()).toEqual(['Puzzle Box']);
    });
    expect(calls.searchGames).toHaveBeenLastCalledWith(
      { text: '', categoryId: 'puzzle', includeDrafts: true },
      expect.anything(),
    );
  });

  it('ticks the games already chosen and keeps their order, adding new ones at the end', async () => {
    const onPick = vi.fn<(games: PickedGame[]) => void>();
    const user = renderPicker({ selected: [CAR_RACING], onPick });
    await vi.waitFor(async () => {
      expect(await matchTitles()).toHaveLength(20);
    });
    expect(box('Car Racing').checked).toBe(true);
    expect(box('Puzzle Box').checked).toBe(false);

    await user.click(box('Racer 2'));
    await user.click(box('Puzzle Box'));
    expect(screen.getByText(/3 of at most 48 chosen\./)).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Use these games' }));
    expect(onPick.mock.calls[0]?.[0].map((game) => game.id)).toEqual([
      'car-racing',
      'racer-2',
      'puzzle-box',
    ]);
  });

  it('unticking a chosen game takes it off the list', async () => {
    const onPick = vi.fn<(games: PickedGame[]) => void>();
    const user = renderPicker({ selected: [CAR_RACING], onPick });
    await vi.waitFor(async () => {
      expect(await matchTitles()).toHaveLength(20);
    });
    await user.click(box('Car Racing'));
    await user.click(screen.getByRole('button', { name: 'Use these games' }));
    expect(onPick).toHaveBeenCalledWith([]);
  });

  it('stops ticking more games at the limit', async () => {
    const user = renderPicker({ selected: [CAR_RACING], limit: 2 });
    await vi.waitFor(async () => {
      expect(await matchTitles()).toHaveLength(20);
    });
    expect(box('Puzzle Box').disabled).toBe(false);
    await user.click(box('Puzzle Box'));
    expect(
      screen.getByText(/2 of at most 2 chosen\. Untick a game to choose another\./),
    ).toBeDefined();
    expect(box('Racer 1').disabled).toBe(true);
    // A chosen game can still be unticked.
    expect(box('Car Racing').disabled).toBe(false);
    await user.click(box('Car Racing'));
    expect(box('Racer 1').disabled).toBe(false);
  });

  it('works from the keyboard', async () => {
    const onPick = vi.fn<(games: PickedGame[]) => void>();
    const user = renderPicker({ onPick });
    await vi.waitFor(async () => {
      expect(await matchTitles()).toHaveLength(20);
    });
    box('Car Racing').focus();
    await user.keyboard(' ');
    expect(box('Car Racing').checked).toBe(true);
    screen.getByRole('button', { name: 'Use these games' }).focus();
    await user.keyboard('{Enter}');
    expect(onPick.mock.calls[0]?.[0].map((game) => game.title)).toEqual(['Car Racing']);
  });

  it('says when no game matches, and when the games could not load', async () => {
    const user = renderPicker();
    await user.type(screen.getByLabelText('Find games'), 'zzz');
    expect(await screen.findByText('No game matches.')).toBeDefined();

    calls.searchGames.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-1' }),
    );
    await user.type(screen.getByLabelText('Find games'), 'z');
    expect(
      await screen.findByText('The games could not load. Change the search to try again.'),
    ).toBeDefined();
  });

  it('asks for the games permission instead of searching without it', () => {
    renderPicker({ permissions: ['homepage.manage'] });
    expect(screen.getByRole('alert').textContent).toBe(
      'Choosing games needs the “See games” permission. Ask an admin who manages roles.',
    );
    expect(calls.searchGames).not.toHaveBeenCalled();
  });
});

describe('pickedFromListItem', () => {
  it('keeps the list fields and says a published game that is not disabled is visible', () => {
    expect(
      pickedFromListItem(sampleGame({ id: 'a', title: 'A', slug: 'a', status: 'PUBLISHED' })),
    ).toEqual({
      id: 'a',
      slug: 'a',
      title: 'A',
      status: 'PUBLISHED',
      isVisibleToPlayers: true,
      thumbnail: null,
    });
    expect(
      pickedFromListItem(sampleGame({ status: 'PUBLISHED', isDisabled: true })).isVisibleToPlayers,
    ).toBe(false);
    expect(pickedFromListItem(sampleGame({ status: 'DRAFT' })).isVisibleToPlayers).toBe(false);
  });
});
