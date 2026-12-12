import { screen, waitFor, within } from '@testing-library/react';
import type { AdminGame, AdminGameListItem, ListGamesQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { textOf } from '@/test/dom-text';
import { renderInPanel } from '@/test/admin-users-samples';
import { gamePage, sampleAdminGame, sampleGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GamesBinScreen } from './games-bin-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listGames: vi.fn<(params: ListGamesQuery) => Promise<ListResult<AdminGameListItem>>>(),
  restoreGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  deleteGameForever: vi.fn<(gameId: string) => Promise<void>>(),
}));
vi.mock('../api/games.api', () => api);

const BINNED_AT = '2026-12-10T09:30:00.000Z';

/** The games the mocked API holds in the bin. */
let binned: AdminGameListItem[] = [];

function apiError(status: number, code: ApiError['code'], message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-7' });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

function renderBin(): ReturnType<typeof renderInPanel> {
  return renderInPanel(<GamesBinScreen />, { permissions: ['games.view', 'games.delete'] });
}

async function chooseFromMenu(
  user: ReturnType<typeof renderInPanel>,
  title: string,
  item: string,
): Promise<void> {
  await screen.findByRole('link', { name: title });
  await user.click(screen.getByRole('button', { name: `Actions for ${title}` }));
  await user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: item }));
}

beforeEach(() => {
  memoryRouter.reset('/games/trash');
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  binned = [
    sampleGame({ id: 'old-racer', title: 'Old Racer', deletedAt: BINNED_AT, updatedAt: BINNED_AT }),
    sampleGame({
      id: 'block-drop',
      title: 'Block Drop',
      deletedAt: BINNED_AT,
      updatedAt: BINNED_AT,
    }),
  ];
  api.listGames.mockImplementation((params) => Promise.resolve(gamePage(binned, params)));
});

describe('the bin', () => {
  it('asks the API for the games in the bin only, and says when each one went there', async () => {
    renderBin();
    const row = (await screen.findByRole('link', { name: 'Old Racer' })).closest('tr');
    expect(api.listGames.mock.calls[0]?.[0]).toMatchObject({ deleted: 'only', page: 1 });
    expect(screen.getByRole('heading', { level: 1, name: 'Bin' })).toBeDefined();
    expect(textOf(row)).toContain('10 Dec 2026');
    expect(screen.getByRole('link', { name: 'Old Racer' }).getAttribute('href')).toBe(
      '/games/old-racer',
    );
    expect(screen.getByRole('link', { name: 'Back to the games' }).getAttribute('href')).toBe(
      '/games',
    );
  });

  it('says when the bin is empty', async () => {
    binned = [];
    renderBin();
    expect(await screen.findByText('The bin is empty')).toBeDefined();
  });

  it('restores a game and loads the bin again', async () => {
    api.restoreGame.mockImplementation((gameId) => {
      binned = binned.filter((game) => game.id !== gameId);
      return Promise.resolve(sampleAdminGame({ id: gameId, title: 'Old Racer' }));
    });
    const user = renderBin();
    await chooseFromMenu(user, 'Old Racer', 'Restore');

    await waitFor(() => {
      expect(successToasts()).toEqual(["'Old Racer' restored"]);
    });
    expect(api.restoreGame).toHaveBeenCalledWith('old-racer');
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Old Racer' })).toBeNull();
    });
  });

  it('says why a game could not be restored', async () => {
    api.restoreGame.mockRejectedValue(
      apiError(
        409,
        'SLUG_TAKEN',
        'Another game now uses this slug. Change that game’s slug first.',
      ),
    );
    const user = renderBin();
    await chooseFromMenu(user, 'Old Racer', 'Restore');
    await waitFor(() => {
      expect(currentToasts().find((item) => item.kind === 'error')?.message).toBe(
        'Another game now uses this slug. Change that game’s slug first.',
      );
    });
  });

  it('deletes a game forever only once its title is typed exactly', async () => {
    api.deleteGameForever.mockImplementation((gameId) => {
      binned = binned.filter((game) => game.id !== gameId);
      return Promise.resolve();
    });
    const user = renderBin();
    await chooseFromMenu(user, 'Old Racer', 'Delete forever');
    const dialog = await screen.findByRole('alertdialog', { name: "Delete 'Old Racer' forever?" });
    expect(textOf(dialog)).toContain('This cannot be undone.');
    const confirm = within(dialog).getByRole('button', { name: 'Delete forever' });
    const typed = within(dialog).getByLabelText('Type "Old Racer" to confirm');

    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.type(typed, 'old racer');
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.clear(typed);
    await user.type(typed, 'Old Racer');
    expect(confirm.hasAttribute('disabled')).toBe(false);
    expect(api.deleteGameForever).not.toHaveBeenCalled();
    await user.click(confirm);

    await waitFor(() => {
      expect(successToasts()).toEqual(["'Old Racer' deleted forever"]);
    });
    expect(api.deleteGameForever).toHaveBeenCalledWith('old-racer');
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Old Racer' })).toBeNull();
    });
  });

  it('keeps the dialog open with the reason when the API refuses', async () => {
    api.deleteGameForever.mockRejectedValue(
      apiError(
        409,
        'INVALID_STATE_TRANSITION',
        'A build of this game is still uploading or being processed. Wait for it to end, then try again.',
      ),
    );
    const user = renderBin();
    await chooseFromMenu(user, 'Block Drop', 'Delete forever');
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByLabelText('Type "Block Drop" to confirm'), 'Block Drop');
    await user.click(within(dialog).getByRole('button', { name: 'Delete forever' }));

    expect(textOf(await within(dialog).findByRole('alert'))).toBe(
      'A build of this game is still uploading or being processed. Wait for it to end, then try again.',
    );
    expect(successToasts()).toEqual([]);
  });
});
