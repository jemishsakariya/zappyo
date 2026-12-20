// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { publicGame } from '@/test/fixtures/public-game';

import { ApiUnavailableError } from './api-errors';
import { fetchGameIsolation, GAME_ISOLATION_TIMEOUT_MS } from './game-isolation.service';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function answerWith(body: unknown, status = 200): ReturnType<typeof vi.fn<typeof fetch>> {
  const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('fetchGameIsolation', () => {
  it('reads the game from the given API address, with a time limit and never from a cache', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const game = publicGame();
    const fetchMock = answerWith({
      data: { ...game, play: { ...game.play, isCrossOriginIsolated: true } },
    });

    await expect(fetchGameIsolation('http://api:4000', 'car-racing')).resolves.toBe(true);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('http://api:4000/v1/games/car-racing');
    expect(init?.cache).toBe('no-store');
    expect(timeout).toHaveBeenCalledWith(GAME_ISOLATION_TIMEOUT_MS);
  });

  it('is false for a game with the switch off', async () => {
    answerWith({ data: publicGame() });
    await expect(fetchGameIsolation('http://api:4000', 'car-racing')).resolves.toBe(false);
  });

  it('is false for a game the public cannot see', async () => {
    answerWith({ error: { code: 'NOT_FOUND', message: 'No such game.', requestId: 'r1' } }, 404);
    await expect(fetchGameIsolation('http://api:4000', 'gone')).resolves.toBe(false);
  });

  it('throws when the API cannot answer', async () => {
    answerWith({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Later.', requestId: 'r1' } }, 503);
    await expect(fetchGameIsolation('http://api:4000', 'car-racing')).rejects.toBeInstanceOf(
      ApiUnavailableError,
    );
  });
});
