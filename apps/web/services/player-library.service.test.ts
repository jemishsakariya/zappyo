import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  addAccountFavorite,
  getAccountPlays,
  loadProgress,
  removeAccountFavorite,
  saveProgress,
  syncAccountPlays,
  syncFavorites,
} from './player-library.service';

afterEach(() => {
  vi.unstubAllGlobals();
});

function answer(body: unknown, status = 200): Response {
  return status === 204 ? new Response(null, { status }) : Response.json(body, { status });
}

describe('player library service', () => {
  it('calls the account routes through /api with the session cookie', async () => {
    const answers = [
      answer({ data: { slugs: ['a-game'] } }),
      answer(null, 204),
      answer(null, 204),
      answer({ data: [] }),
      answer({ data: [] }),
      answer({ data: { data: { level: 2 }, savedAt: '2026-12-15T10:00:00.000Z' } }),
      answer({ data: { data: { level: 3 }, savedAt: '2026-12-15T10:00:00.000Z' } }),
    ];
    const fetchMock = vi.fn(() => Promise.resolve(answers.shift() ?? answer({}, 500)));
    vi.stubGlobal('fetch', fetchMock);

    expect(await syncFavorites(['a-game'])).toEqual(['a-game']);
    await addAccountFavorite('a game');
    await removeAccountFavorite('a-game');
    expect(await getAccountPlays()).toEqual([]);
    expect(
      await syncAccountPlays([{ slug: 'a-game', playedAt: '2026-12-15T10:00:00.000Z' }]),
    ).toEqual([]);
    expect((await loadProgress('a-game')).data).toEqual({ level: 2 });
    expect((await saveProgress('a-game', { level: 3 })).data).toEqual({ level: 3 });

    const calls = fetchMock.mock.calls.map((call: unknown[]) => {
      const init: unknown = call[1];
      const method = init instanceof Object && 'method' in init ? init.method : null;
      return [call[0], method];
    });
    expect(calls).toEqual([
      ['/api/v1/me/favorites/sync', 'POST'],
      ['/api/v1/me/favorites/a%20game', 'PUT'],
      ['/api/v1/me/favorites/a-game', 'DELETE'],
      ['/api/v1/me/recently-played', 'GET'],
      ['/api/v1/me/recently-played/sync', 'POST'],
      ['/api/v1/me/progress/a-game', 'GET'],
      ['/api/v1/me/progress/a-game', 'PUT'],
    ]);
  });
});
