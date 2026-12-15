import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lookupGames } from '@/services/game-lookup.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import { FAVORITES_STORAGE_KEY } from '../lib/favorites-storage';
import { FavoritesSection } from './favorites-section';

vi.mock('@/services/game-lookup.service', () => ({ lookupGames: vi.fn() }));

const lookup = vi.mocked(lookupGames);

beforeEach(() => {
  lookup.mockReset();
});

afterEach(() => {
  window.localStorage.clear();
});

function renderSection(): void {
  render(<FavoritesSection title="Your favorites" headingId="section-favorites" limit={2} />);
}

describe('FavoritesSection', () => {
  it('draws nothing for a visitor without favorites, and asks nothing', () => {
    renderSection();
    expect(screen.queryByRole('heading', { name: 'Your favorites' })).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('shows the newest favorites up to the limit, with "See all"', async () => {
    window.localStorage.setItem(
      FAVORITES_STORAGE_KEY,
      JSON.stringify(['car-race', 'block-drop', 'old-game']),
    );
    lookup.mockResolvedValue([
      gameSummary({ slug: 'car-race', title: 'Car Race' }),
      gameSummary({ slug: 'block-drop', title: 'Block Drop' }),
    ]);
    renderSection();

    expect(await screen.findByRole('heading', { name: 'Your favorites' })).toBeDefined();
    expect(lookup).toHaveBeenCalledWith(['car-race', 'block-drop'], expect.anything());
    expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe('/favorites');
    expect(screen.getAllByRole('img', { name: 'In your favorites' })).toHaveLength(2);
  });

  it('stays hidden when the games cannot be loaded or none is public any more', async () => {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(['gone-game']));
    lookup.mockResolvedValueOnce([]);
    renderSection();
    await waitFor(() => {
      expect(lookup).toHaveBeenCalledOnce();
    });
    expect(screen.queryByRole('heading', { name: 'Your favorites' })).toBeNull();

    lookup.mockRejectedValueOnce(new Error('offline'));
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(['block-drop']));
    renderSection();
    await waitFor(() => {
      expect(lookup).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('heading', { name: 'Your favorites' })).toBeNull();
  });
});
