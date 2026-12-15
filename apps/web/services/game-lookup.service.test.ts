import { afterEach, describe, expect, it, vi } from 'vitest';

import { gameSummary } from '@/test/fixtures/game-summary';

import { lookupGames } from './game-lookup.service';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('lookupGames', () => {
  it('posts the slugs from the browser through /api and returns the checked tiles', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ data: [gameSummary()] })));
    vi.stubGlobal('fetch', fetchMock);

    const games = await lookupGames(['block-drop', 'gone-game']);

    expect(games.map((game) => game.slug)).toEqual(['block-drop']);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/games/lookup',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ slugs: ['block-drop', 'gone-game'] }),
        credentials: 'same-origin',
      }),
    );
  });

  it('asks nothing for an empty list', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await lookupGames([])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
