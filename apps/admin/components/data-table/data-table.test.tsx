import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PaginationQuerySchema } from '@zappyo/validation';
import Link from 'next/link';
import { useEffect, useRef, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { useUrlTableState } from '@/hooks/use-url-table-state';
import { ApiError } from '@/services/api-error';
import type { ListResult } from '@/services/api-client';
import { memoryRouter } from '@/test/memory-router';

import { DataTable } from './data-table';
import { SEARCH_DEBOUNCE_MS } from './data-table-toolbar';
import type { BulkAction, DataTableColumn, RowAction } from './types';

vi.mock('next/navigation', () => import('@/test/memory-router'));

type Game = { id: string; title: string; status: 'DRAFT' | 'PUBLISHED'; plays: number };

const GAMES: Game[] = Array.from({ length: 30 }, (_, index) => ({
  id: `game-${String(index + 1)}`,
  title: `Game ${String(index + 1).padStart(2, '0')}`,
  status: index % 3 === 0 ? 'DRAFT' : 'PUBLISHED',
  plays: (index + 1) * 100,
}));

const GameListQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).optional(),
  sort: z.enum(['title', '-title', 'plays', '-plays']).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
});
type GameListQuery = z.output<typeof GameListQuerySchema>;

const COLUMNS: DataTableColumn<Game>[] = [
  {
    id: 'title',
    header: 'Title',
    sortField: 'title',
    card: 'title',
    cell: (game) => <Link href={`/games/${game.id}`}>{game.title}</Link>,
  },
  { id: 'status', header: 'Status', card: 'status', cell: (game) => game.status },
  {
    id: 'plays',
    header: 'Plays',
    sortField: 'plays',
    firstSort: 'desc',
    align: 'end',
    cell: (game) => game.plays,
  },
];

/** What the list endpoint would answer, from the sample games. */
function listGames(params: GameListQuery): ListResult<Game> {
  let rows = GAMES.filter(
    (game) =>
      (params.status === undefined || game.status === params.status) &&
      (params.q === undefined || game.title.toLowerCase().includes(params.q.toLowerCase())),
  );
  const total = rows.length;
  rows = rows.slice((params.page - 1) * params.pageSize, params.page * params.pageSize);
  return {
    data: rows,
    meta: {
      page: params.page,
      pageSize: params.pageSize,
      total,
      totalPages: Math.ceil(total / params.pageSize),
    },
  };
}

let answer: (params: GameListQuery) => Promise<ListResult<Game>>;

type ScreenOptions = {
  rowActions?: (game: Game) => readonly RowAction[];
  bulkActions?: readonly BulkAction<Game>[];
  /** Draws a focusable heading and passes it as `fallbackFocusTo`. */
  withHeading?: boolean;
};

/** Loads the shown page again, as a feature's mutation would. */
let reload: () => Promise<unknown> = () => Promise.resolve();

function GamesScreen({ rowActions, bulkActions, withHeading = false }: ScreenOptions): JSX.Element {
  const state = useUrlTableState(GameListQuerySchema);
  const query = useQuery({
    queryKey: ['games', state.params],
    queryFn: () => answer(state.params),
  });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    reload = () => query.refetch();
  });
  return (
    <>
      {withHeading ? (
        <h1 ref={heading} tabIndex={-1}>
          Games
        </h1>
      ) : null}
      <DataTable
        label="Games"
        subject="the games"
        columns={COLUMNS}
        query={query}
        state={state}
        getRowId={(game) => game.id}
        getRowLabel={(game) => game.title}
        searchLabel="Search games"
        filters={[
          {
            key: 'status',
            label: 'Status',
            options: [
              { value: 'DRAFT', label: 'Draft' },
              { value: 'PUBLISHED', label: 'Published' },
            ],
          },
        ]}
        emptyTitle="No games yet"
        emptyHint="Add the first game to start the catalogue."
        {...(rowActions === undefined ? {} : { rowActions })}
        {...(bulkActions === undefined ? {} : { bulkActions })}
        {...(withHeading ? { fallbackFocusTo: heading } : {})}
      />
    </>
  );
}

function renderScreen(
  path = '/games',
  options: ScreenOptions = {},
): ReturnType<typeof userEvent.setup> {
  memoryRouter.reset(path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <GamesScreen {...options} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

async function rowsShown(): Promise<HTMLElement[]> {
  const table = await screen.findByRole('table', { name: 'Games' });
  return within(table).getAllByRole('row').slice(1);
}

beforeEach(() => {
  answer = (params) => Promise.resolve(listGames(params));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the four states', () => {
  it('shows skeleton rows while loading, announced as loading', () => {
    answer = () => new Promise(() => undefined);
    renderScreen();
    expect(screen.getByRole('status').textContent).toBe('Loading the games');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the error state with the request id, and Try again loads again', async () => {
    answer = vi
      .fn<(params: GameListQuery) => Promise<ListResult<Game>>>()
      .mockRejectedValueOnce(
        new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'x', requestId: 'req-5' }),
      )
      .mockImplementation((params) => Promise.resolve(listGames(params)));
    const user = renderScreen();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('We could not load the games');
    expect(alert.textContent).toContain('Request id: req-5');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await rowsShown()).toHaveLength(24);
  });

  it('says "nothing yet" for an empty list, and "no match" with Clear filters when filtered', async () => {
    answer = (params) =>
      Promise.resolve({
        data: [],
        meta: { page: params.page, pageSize: params.pageSize, total: 0, totalPages: 0 },
      });
    renderScreen();
    expect(await screen.findByRole('heading', { name: 'No games yet' })).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();
  });

  it('offers Clear filters when a search finds nothing', async () => {
    const user = renderScreen('/games?q=zzz&status=DRAFT');
    expect(
      await screen.findByRole('heading', { name: 'No games match these filters' }),
    ).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(memoryRouter.current()).toBe('/games');
    expect(await rowsShown()).toHaveLength(24);
  });

  it('shows the rows, the range and the pages', async () => {
    renderScreen();
    expect(await rowsShown()).toHaveLength(24);
    const pagination = screen.getByRole('navigation', { name: 'Pagination' });
    expect(pagination.textContent).toContain('1–24 of 30');
    expect(pagination.textContent).toContain('Page 1 of 2');
  });
});

describe('the URL', () => {
  it('sorting by a header pushes the sort and marks the header', async () => {
    const user = renderScreen('/games?page=2');
    await rowsShown();
    await user.click(screen.getByRole('button', { name: 'Title' }));
    expect(memoryRouter.push).toHaveBeenLastCalledWith('/games?sort=title', { scroll: false });
    await waitFor(() => {
      expect(screen.getByRole('columnheader', { name: 'Title' }).getAttribute('aria-sort')).toBe(
        'ascending',
      );
    });
    await user.click(screen.getByRole('button', { name: 'Title' }));
    expect(memoryRouter.current()).toBe('/games?sort=-title');

    await user.click(screen.getByRole('button', { name: 'Plays' }));
    expect(memoryRouter.current()).toBe('/games?sort=-plays');
    expect(screen.getByRole('columnheader', { name: 'Plays' }).getAttribute('aria-sort')).toBe(
      'descending',
    );
  });

  it('paging pushes the page; the page size starts again on page 1', async () => {
    const user = renderScreen();
    await rowsShown();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(memoryRouter.push).toHaveBeenLastCalledWith('/games?page=2', { scroll: false });
    await waitFor(async () => {
      expect(await rowsShown()).toHaveLength(6);
    });
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    // Next is off on the last page, so it gives focus to Previous rather than to the page itself.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Previous' }));

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Next' }));
    });

    await user.selectOptions(screen.getByLabelText('Rows per page'), '48');
    expect(memoryRouter.current()).toBe('/games?pageSize=48');
  });

  it('a filter replaces the history entry and starts again on page 1', async () => {
    const user = renderScreen('/games?page=2');
    await rowsShown();
    await user.selectOptions(screen.getByLabelText('Status'), 'DRAFT');
    expect(memoryRouter.replace).toHaveBeenLastCalledWith('/games?status=DRAFT', { scroll: false });
    expect(memoryRouter.push).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Remove Status: Draft' })).toBeDefined();
  });

  it('search waits 300 ms after the last key, then replaces the entry on page 1', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    renderScreen('/games?page=2');
    await rowsShown();
    await user.type(screen.getByLabelText('Search games'), 'Game 1');
    expect(memoryRouter.replace).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    });
    expect(memoryRouter.replace).toHaveBeenCalledTimes(1);
    expect(memoryRouter.current()).toBe('/games?q=Game+1');
  });

  it('/ focuses the search, but is typed as a character inside a field', async () => {
    const user = renderScreen('/games');
    await rowsShown();
    const search = screen.getByLabelText('Search games');
    await user.keyboard('/');
    expect(document.activeElement).toBe(search);
    expect(search).toHaveProperty('value', '');

    await user.type(search, 'a/b');
    expect(search).toHaveProperty('value', 'a/b');
    const status = screen.getByRole('combobox', { name: 'Status' });
    status.focus();
    await user.keyboard('/');
    expect(document.activeElement).toBe(status);
  });

  it('shows the search and filters as chips; Clear all removes them', async () => {
    const user = renderScreen('/games?q=Game&status=PUBLISHED&sort=title');
    await rowsShown();
    const chips = screen.getByRole('list', { name: 'Active filters' });
    expect(chips.textContent).toContain('Search: Game');
    expect(chips.textContent).toContain('Status: Published');
    await user.click(within(chips).getByRole('button', { name: 'Remove Search: Game' }));
    expect(memoryRouter.current()).toBe('/games?sort=title&status=PUBLISHED');
    await user.click(await screen.findByRole('button', { name: 'Clear all' }));
    expect(memoryRouter.current()).toBe('/games?sort=title');
  });

  it('falls back to the defaults for invalid values in the URL', async () => {
    renderScreen('/games?page=-1&pageSize=9999&status=NOPE');
    expect(await rowsShown()).toHaveLength(24);
    expect(screen.queryByRole('list', { name: 'Active filters' })).toBeNull();
  });
});

describe('selection and the bulk bar', () => {
  it('appears on selection, runs the action on the chosen rows after confirm, then clears', async () => {
    const hide = vi.fn();
    const user = renderScreen('/games', {
      bulkActions: [
        {
          label: 'Hide',
          destructive: true,
          onAction: hide,
          confirm: (rows) => ({
            title: `Hide ${String(rows.length)} games?`,
            description: 'They leave the website.',
            confirmLabel: 'Hide games',
          }),
        },
      ],
    });
    await rowsShown();
    expect(screen.queryByRole('region', { name: 'Bulk actions' })).toBeNull();

    await user.click(screen.getByRole('checkbox', { name: 'Select Game 01' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Game 03' }));
    const bar = screen.getByRole('region', { name: 'Bulk actions' });
    expect(bar.textContent).toContain('2 selected');

    await user.click(within(bar).getByRole('button', { name: 'Hide' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Hide 2 games?' });
    expect(hide).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Hide games' }));
    expect(hide).toHaveBeenCalledWith([GAMES[0], GAMES[2]]);
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Bulk actions' })).toBeNull();
    });
  });

  it('keeps the rows chosen when an action of its own says nothing was done', async () => {
    const answers = [false, undefined];
    const choose = vi.fn(() => Promise.resolve(answers.shift()));
    const user = renderScreen('/games', {
      bulkActions: [{ label: 'Set group', onAction: choose }],
    });
    await rowsShown();
    await user.click(screen.getByRole('checkbox', { name: 'Select Game 02' }));
    const bar = screen.getByRole('region', { name: 'Bulk actions' });

    // No confirm: the action runs at once, here answering that it was cancelled.
    await user.click(within(bar).getByRole('button', { name: 'Set group' }));
    expect(choose).toHaveBeenCalledWith([GAMES[1]]);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => {
      expect(choose).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('region', { name: 'Bulk actions' }).textContent).toContain(
      '1 selected',
    );

    // Done this time: the rows are unselected.
    await user.click(within(bar).getByRole('button', { name: 'Set group' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Bulk actions' })).toBeNull();
    });
  });

  it('selects every row of the page at once, and forgets the selection on another page', async () => {
    const user = renderScreen('/games', { bulkActions: [{ label: 'Publish', onAction: vi.fn() }] });
    await rowsShown();
    await user.click(screen.getByRole('checkbox', { name: 'Select all rows on this page' }));
    expect(screen.getByRole('region', { name: 'Bulk actions' }).textContent).toContain(
      '24 selected',
    );
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Bulk actions' })).toBeNull();
    });
  });
});

describe('row actions and the keyboard', () => {
  const remove = vi.fn<(id: string, opener: HTMLElement | null) => void>();
  const actions = (game: Game): RowAction[] => [
    { label: 'Open', href: `/games/${game.id}` },
    {
      label: 'Delete',
      destructive: true,
      onSelect: (opener) => {
        remove(game.id, opener);
      },
      confirm: {
        title: `Delete ${game.title}?`,
        description: 'This cannot be undone.',
        confirmLabel: 'Delete game',
      },
    },
  ];

  it('opens the row menu from the keyboard, puts destructive actions last in red, and asks first', async () => {
    remove.mockReset();
    const user = renderScreen('/games', { rowActions: actions });
    await rowsShown();
    const button = screen.getByRole('button', { name: 'Actions for Game 02' });
    button.focus();
    await user.keyboard('{Enter}');
    const menu = await screen.findByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Open', 'Delete']);
    expect(items[0]?.getAttribute('href')).toBe('/games/game-2');
    expect(items[1]?.classList.contains('text-danger')).toBe(true);
    expect(within(menu).getByRole('separator')).toBeDefined();

    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Game 02?' });
    expect(remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete game' }));
    // The action gets the menu button it came from, for a dialog of its own.
    expect(remove).toHaveBeenCalledWith(
      'game-2',
      screen.getByRole('button', { name: 'Actions for Game 02' }),
    );
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Actions for Game 02' }),
      );
    });
  });

  it('sends focus to fallbackFocusTo when the confirmed action removed the row', async () => {
    const removed = new Set<string>();
    answer = (params) => {
      const page = listGames(params);
      return Promise.resolve({ ...page, data: page.data.filter((game) => !removed.has(game.id)) });
    };
    const user = renderScreen('/games', {
      withHeading: true,
      rowActions: (game) => [
        {
          label: 'Delete',
          destructive: true,
          confirm: {
            title: `Delete ${game.title}?`,
            description: 'Gone.',
            confirmLabel: 'Delete game',
          },
          onSelect: async () => {
            removed.add(game.id);
            await reload();
          },
        },
      ],
    });
    await rowsShown();
    await user.click(screen.getByRole('button', { name: 'Actions for Game 02' }));
    await user.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Delete' }),
    );
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete Game 02?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete game' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Actions for Game 02' })).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Games' }));
    });
  });

  it('moves through each row with Tab: checkbox, title link, then the menu', async () => {
    const user = renderScreen('/games', {
      rowActions: actions,
      bulkActions: [{ label: 'Publish', onAction: vi.fn() }],
    });
    await rowsShown();
    // The header row comes first: select all, then the sortable headers.
    screen.getByRole('checkbox', { name: 'Select all rows on this page' }).focus();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Title' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Plays' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Select Game 01' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Game 01' }));
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Actions for Game 01' }),
    );
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Select Game 02' }));
  });
});

describe('on a phone', () => {
  it('draws stacked cards with the title, the status and labelled values', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 48rem)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    renderScreen();
    const list = await screen.findByRole('list', { name: 'Games' });
    expect(screen.queryByRole('table')).toBeNull();
    const first = within(list).getAllByRole('listitem')[0];
    expect(first?.textContent).toContain('Game 01');
    expect(within(first ?? document.body).getByRole('term').textContent).toBe('Plays');
    expect(within(first ?? document.body).getByRole('definition').textContent).toBe('100');
  });
});
