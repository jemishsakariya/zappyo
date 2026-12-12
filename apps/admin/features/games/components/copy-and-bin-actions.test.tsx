import { screen, waitFor, within } from '@testing-library/react';
import type { AdminGame, PermissionKey } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { currentToasts, toast } from '@/components/feedback/toast-store';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { CopyAndBinActions } from './copy-and-bin-actions';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  duplicateGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  moveGameToBin: vi.fn<(gameId: string) => Promise<void>>(),
  restoreGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
}));
vi.mock('../api/games.api', () => api);

const GAME = sampleAdminGame();

function renderActions(
  permissions: readonly PermissionKey[],
  game: AdminGame = GAME,
): ReturnType<typeof renderInPanel> {
  return renderInPanel(<CopyAndBinActions game={game} />, { permissions });
}

function successToasts(): string[] {
  return currentToasts()
    .filter((item) => item.kind === 'success')
    .map((item) => item.message);
}

beforeEach(() => {
  memoryRouter.reset(`/games/${GAME.id}/publication`);
  toast.clear();
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
});

describe('copy or remove', () => {
  it('shows Duplicate alone with games.create', () => {
    renderActions(['games.view', 'games.create']);
    expect(screen.getByRole('heading', { name: 'Copy or remove' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Move to bin' })).toBeNull();
  });

  it('shows Move to bin alone with games.delete', () => {
    renderActions(['games.view', 'games.delete']);
    expect(screen.getByRole('button', { name: 'Move to bin' }).className).toContain('bg-danger');
    expect(screen.queryByRole('button', { name: 'Duplicate' })).toBeNull();
  });

  it('shows nothing to an admin who may neither copy nor delete, or for a game in the bin', () => {
    renderActions(['games.view', 'games.edit', 'games.publish']);
    expect(screen.queryByRole('heading', { name: 'Copy or remove' })).toBeNull();
    renderActions(
      ['games.view', 'games.create', 'games.delete'],
      sampleAdminGame({ deletedAt: '2026-12-01T10:00:00.000Z' }),
    );
    expect(screen.queryByRole('heading', { name: 'Copy or remove' })).toBeNull();
  });

  it('copies the game and opens the copy', async () => {
    api.duplicateGame.mockResolvedValue(
      sampleAdminGame({ id: '01900000-0000-7000-8000-0000000000c2', title: 'Car Racing (copy)' }),
    );
    const user = renderActions(['games.view', 'games.create']);
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/games/01900000-0000-7000-8000-0000000000c2');
    });
    expect(api.duplicateGame).toHaveBeenCalledWith(GAME.id);
    expect(successToasts()).toEqual(["Copy created: 'Car Racing (copy)'"]);
  });

  it('says why a copy failed and stays on the game', async () => {
    api.duplicateGame.mockRejectedValue(
      new ApiError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'This game does not exist.',
        requestId: 'r',
      }),
    );
    const user = renderActions(['games.view', 'games.create']);
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => {
      expect(currentToasts().find((item) => item.kind === 'error')?.message).toBe(
        'This game does not exist.',
      );
    });
    expect(memoryRouter.push).not.toHaveBeenCalled();
  });

  it('asks, moves the game to the bin, goes to the games list and offers Undo', async () => {
    api.moveGameToBin.mockResolvedValue(undefined);
    const user = renderActions(['games.view', 'games.delete']);
    await user.click(screen.getByRole('button', { name: 'Move to bin' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: "Move 'Car Racing' to the bin?",
    });
    expect(api.moveGameToBin).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Move to bin' }));

    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/games');
    });
    expect(api.moveGameToBin).toHaveBeenCalledWith(GAME.id);
    const moved = currentToasts().find((item) => item.kind === 'success');
    expect(moved?.message).toBe("'Car Racing' moved to the bin");
    expect(moved?.kind === 'success' ? moved.action?.label : null).toBe('Undo');
  });

  it('keeps the dialog open with the reason when the move is refused', async () => {
    api.moveGameToBin.mockRejectedValue(
      new ApiError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'This game does not exist.',
        requestId: 'r',
      }),
    );
    const user = renderActions(['games.view', 'games.delete']);
    await user.click(screen.getByRole('button', { name: 'Move to bin' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Move to bin' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'This game does not exist.',
    );
    expect(memoryRouter.push).not.toHaveBeenCalled();
    expect(successToasts()).toEqual([]);
  });
});
