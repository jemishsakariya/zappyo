import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lookupGames } from '@/services/game-lookup.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import { RECENTLY_PLAYED_STORAGE_KEY } from '../lib/recently-played-storage';
import { RecentlyPlayedList } from './recently-played-list';

vi.mock('@/services/game-lookup.service', () => ({ lookupGames: vi.fn() }));

const lookup = vi.mocked(lookupGames);

beforeEach(() => {
  lookup.mockReset();
});

afterEach(() => {
  window.localStorage.clear();
});

function savePlays(slugs: string[]): void {
  window.localStorage.setItem(
    RECENTLY_PLAYED_STORAGE_KEY,
    JSON.stringify(slugs.map((slug) => ({ slug, playedAt: '2026-12-15T10:00:00.000Z' }))),
  );
}

describe('RecentlyPlayedList', () => {
  it('shows "Nothing played yet" without asking the API when nothing was played', async () => {
    render(<RecentlyPlayedList />);
    expect(await screen.findByRole('heading', { name: 'Nothing played yet' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Browse all games' }).getAttribute('href')).toBe(
      '/games',
    );
    expect(lookup).not.toHaveBeenCalled();
  });

  it('shows the games newest first, leaving out a game players can no longer see', async () => {
    savePlays(['car-race', 'hidden-game', 'block-drop']);
    lookup.mockResolvedValue([
      gameSummary({ slug: 'block-drop', title: 'Block Drop' }),
      gameSummary({ slug: 'car-race', title: 'Car Race' }),
    ]);
    render(<RecentlyPlayedList />);

    await screen.findByText('Car Race');
    const links = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'))
      .filter((href) => href?.startsWith('/games/'));
    expect(links).toEqual(['/games/car-race', '/games/block-drop']);
    expect(lookup).toHaveBeenCalledWith(
      ['car-race', 'hidden-game', 'block-drop'],
      expect.anything(),
    );
  });

  it('offers Try again when the games cannot be loaded', async () => {
    savePlays(['car-race']);
    lookup.mockRejectedValueOnce(new Error('offline'));
    lookup.mockResolvedValueOnce([gameSummary({ slug: 'car-race', title: 'Car Race' })]);
    render(<RecentlyPlayedList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Car Race')).toBeDefined();
  });
});
