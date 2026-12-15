import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { lookupGames } from '@/services/game-lookup.service';
import { gameSummary } from '@/test/fixtures/game-summary';

import { RECENTLY_PLAYED_STORAGE_KEY } from '../lib/recently-played-storage';
import { RecentlyPlayedSection } from './recently-played-section';

vi.mock('@/services/game-lookup.service', () => ({ lookupGames: vi.fn() }));

const lookup = vi.mocked(lookupGames);
const PLAYED_AT = '2026-12-15T10:00:00.000Z';

beforeEach(() => {
  lookup.mockReset();
});

afterEach(() => {
  window.localStorage.clear();
});

function savePlays(slugs: string[]): void {
  window.localStorage.setItem(
    RECENTLY_PLAYED_STORAGE_KEY,
    JSON.stringify(slugs.map((slug) => ({ slug, playedAt: PLAYED_AT }))),
  );
}

function renderSection(): void {
  render(<RecentlyPlayedSection title="Continue playing" headingId="section-continue" limit={2} />);
}

describe('RecentlyPlayedSection', () => {
  it('draws nothing for a visitor who played nothing, and asks nothing', () => {
    renderSection();
    expect(screen.queryByRole('heading', { name: 'Continue playing' })).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });

  it('shows the newest games up to the limit as continue cards, with "History"', async () => {
    savePlays(['car-race', 'block-drop', 'old-game']);
    lookup.mockResolvedValue([
      gameSummary({ slug: 'car-race', title: 'Car Race' }),
      gameSummary({ slug: 'block-drop', title: 'Block Drop' }),
    ]);
    renderSection();

    expect(await screen.findByRole('heading', { name: 'Continue playing' })).toBeDefined();
    expect(lookup).toHaveBeenCalledWith(['car-race', 'block-drop'], expect.anything());
    expect(screen.getByRole('link', { name: 'History' }).getAttribute('href')).toBe(
      '/recently-played',
    );
    const cards = screen.getAllByRole('link', { name: /Puzzle$/ });
    expect(cards.map((card) => card.getAttribute('href'))).toEqual([
      '/games/car-race',
      '/games/block-drop',
    ]);
  });

  it('stays hidden when the games cannot be loaded or none is public any more', async () => {
    savePlays(['gone-game']);
    lookup.mockResolvedValueOnce([]);
    renderSection();
    await waitFor(() => {
      expect(lookup).toHaveBeenCalledOnce();
    });
    expect(screen.queryByRole('heading', { name: 'Continue playing' })).toBeNull();
  });
});
