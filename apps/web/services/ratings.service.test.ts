import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiRateLimitedError } from './api-errors';
import { getRating, removeVote, vote } from './ratings.service';

const ANSWER = { data: { myVote: 1, summary: { likes: 12, dislikes: 3, likePercent: 80 } } };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ratings service', () => {
  it('reads, sets and removes the vote through /api with the visitor’s cookies', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json(ANSWER)));
    vi.stubGlobal('fetch', fetchMock);

    expect(await getRating('block drop')).toEqual(ANSWER.data);
    expect(await vote('block drop', -1)).toEqual(ANSWER.data);
    expect(await removeVote('block drop')).toEqual(ANSWER.data);

    const path = '/api/v1/games/block%20drop/rating';
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      path,
      expect.objectContaining({ method: 'GET', credentials: 'same-origin' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      path,
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ value: -1 }),
        credentials: 'same-origin',
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      path,
      expect.objectContaining({ method: 'DELETE', credentials: 'same-origin' }),
    );
  });

  it('turns a refused vote into a typed error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            { error: { code: 'RATE_LIMITED', message: 'Too many requests.', requestId: 'r1' } },
            { status: 429 },
          ),
        ),
      ),
    );
    await expect(vote('block-drop', 1)).rejects.toBeInstanceOf(ApiRateLimitedError);
  });
});
