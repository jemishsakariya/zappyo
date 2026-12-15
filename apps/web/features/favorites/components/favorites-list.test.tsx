import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lookupGames } from '@/services/game-lookup.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import { FAVORITES_STORAGE_KEY } from '../lib/favorites-storage';
import { FavoritesList } from './favorites-list';

vi.mock('@/services/game-lookup.service', () => ({ lookupGames: vi.fn() }));

const lookup = vi.mocked(lookupGames);

function save(slugs: string[]): void {
  window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(slugs));
}

beforeEach(() => {
  lookup.mockReset();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('FavoritesList', () => {
  it('shows the empty state without asking the API when nothing is saved', () => {
    render(<FavoritesList />);
    expect(screen.getByRole('heading', { name: 'No favorites yet' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Browse all games' }).getAttribute('href')).toBe(
      '/games',
    );
    expect(lookup).not.toHaveBeenCalled();
  });

  it('draws the saved games newest first, leaving out a game players can no longer see', async () => {
    save(['car-race', 'gone-game', 'block-drop']);
    lookup.mockResolvedValue([
      gameSummary({ slug: 'car-race', title: 'Car Race' }),
      gameSummary({ slug: 'block-drop', title: 'Block Drop' }),
    ]);
    render(<FavoritesList />);

    expect(screen.getByRole('status', { name: 'Loading your favorites' })).toBeDefined();
    await screen.findByRole('button', { name: 'Remove Car Race from favorites' });
    expect(lookup).toHaveBeenCalledWith(['car-race', 'gone-game', 'block-drop'], expect.anything());
    const links = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'))
      .filter((href) => href?.startsWith('/games/'));
    expect(links).toEqual(['/games/car-race', '/games/block-drop']);
  });

  it('removes a game at once without a new call, then shows the empty state', async () => {
    const user = userEvent.setup();
    save(['block-drop']);
    lookup.mockResolvedValue([gameSummary({ slug: 'block-drop', title: 'Block Drop' })]);
    render(<FavoritesList />);

    await user.click(
      await screen.findByRole('button', { name: 'Remove Block Drop from favorites' }),
    );
    expect(screen.getByRole('heading', { name: 'No favorites yet' })).toBeDefined();
    expect(window.localStorage.getItem(FAVORITES_STORAGE_KEY)).toBe('[]');
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('says when the games could not be loaded, and tries again', async () => {
    const user = userEvent.setup();
    save(['block-drop']);
    lookup.mockRejectedValueOnce(new Error('offline'));
    lookup.mockResolvedValueOnce([gameSummary({ slug: 'block-drop', title: 'Block Drop' })]);
    render(<FavoritesList />);

    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Remove Block Drop from favorites' }),
      ).toBeDefined();
    });
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});
