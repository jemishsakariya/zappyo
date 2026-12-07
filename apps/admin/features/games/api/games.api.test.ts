import type { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleCategory } from '@/test/category-samples';
import { sampleGame } from '@/test/game-samples';

import { listGameCategories, listGames, orderGames, runBulkGames } from './games.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  list: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
  sendWithoutData: vi.fn<(method: string, path: string, options?: unknown) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const ID = '01900000-0000-7000-8000-000000000001';

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the game calls', () => {
  it('read a page of games with the filters as the query, each row checked', async () => {
    const signal = new AbortController().signal;
    const params = {
      page: 1,
      pageSize: 24,
      status: 'DRAFT' as const,
      deleted: 'exclude' as const,
      sort: '-updatedAt' as const,
    };
    await listGames(params, signal);
    expect(client.list).toHaveBeenCalledWith('/games', expect.anything(), {
      query: params,
      signal,
    });
    await listGames(params);
    expect(client.list).toHaveBeenLastCalledWith('/games', expect.anything(), { query: params });
    const schema = client.list.mock.calls[0]?.[1];
    expect(schema?.safeParse(sampleGame({ id: ID })).success).toBe(true);
    expect(schema?.safeParse({ id: ID }).success).toBe(false);
  });

  it('read the categories for the filter as a list', async () => {
    const signal = new AbortController().signal;
    await listGameCategories(signal);
    expect(client.get).toHaveBeenCalledWith('/categories', expect.anything(), { signal });
    await listGameCategories();
    expect(client.get).toHaveBeenLastCalledWith('/categories', expect.anything(), {});
    const schema = client.get.mock.calls[0]?.[1];
    expect(schema?.safeParse([sampleCategory({ id: ID })]).success).toBe(true);
  });

  it('run a bulk action and save the manual order', async () => {
    const body = { action: 'PUBLISH' as const, gameIds: [ID] };
    await runBulkGames(body);
    expect(client.send).toHaveBeenCalledWith('POST', '/games/bulk', expect.anything(), { body });
    expect(
      client.send.mock.calls[0]?.[2].safeParse([{ gameId: ID, isSuccess: true, error: null }])
        .success,
    ).toBe(true);
    await orderGames([ID]);
    expect(client.sendWithoutData).toHaveBeenCalledWith('PUT', '/games/order', {
      body: { orderedGameIds: [ID] },
    });
  });
});
