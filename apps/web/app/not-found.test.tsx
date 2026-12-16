import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { gameSummary } from '@/test/fixtures/game-summary';
import { listGames } from '@/services/games.service';

import NotFound from './not-found';

vi.mock('@/services/games.service', () => ({ listGames: vi.fn() }));
vi.mock('@/lib/server-log', () => ({ logServerWarning: vi.fn() }));
vi.mock('@/features/navigation', () => ({
  SearchBox: ({ label }: { label: string }) => <input aria-label={label} />,
}));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    allowIndexing: true,
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));

const META = { page: 1, pageSize: 6, total: 2, totalPages: 1 };

describe('the 404 page', () => {
  it('links to the popular games and to the full list', async () => {
    vi.mocked(listGames).mockResolvedValue({
      data: [
        gameSummary({ slug: 'neon-runner', title: 'Neon Runner' }),
        gameSummary({ slug: 'sky-lanes', title: 'Sky Lanes' }),
      ],
      meta: META,
    });
    render(await NotFound());

    expect(listGames).toHaveBeenCalledWith({ sort: 'popular', pageSize: 6 });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      "We couldn't find that page",
    );
    const section = screen.getByRole('region', { name: 'Popular games' });
    expect(section.querySelector('a[href="/games/neon-runner"]')).not.toBeNull();
    expect(section.querySelector('a[href="/games/sky-lanes"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'See all' }).getAttribute('href')).toBe(
      '/popular-games',
    );
  });

  it('still answers, without the section, when the games cannot be read', async () => {
    vi.mocked(listGames).mockRejectedValue(new Error('API down'));
    render(await NotFound());

    expect(screen.getByRole('link', { name: 'Go to the home page' }).getAttribute('href')).toBe(
      '/',
    );
    expect(screen.queryByRole('region', { name: 'Popular games' })).toBeNull();
  });
});
