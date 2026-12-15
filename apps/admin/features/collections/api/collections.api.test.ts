import type { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createCollection,
  deleteCollection,
  getCollection,
  listCollections,
  replaceCollectionGames,
  updateCollection,
} from './collections.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  list: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
  sendWithoutData: vi.fn<(method: string, path: string, options?: unknown) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const UPDATED_AT = '2026-12-02T10:00:00.000Z';

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the collection calls', () => {
  it('read a page of collections and one collection, with its id made safe for the path', async () => {
    const signal = new AbortController().signal;
    const params = {
      page: 1,
      pageSize: 24,
      q: 'race',
      status: 'PUBLISHED' as const,
      sort: 'title' as const,
    };
    await listCollections(params, signal);
    expect(client.list).toHaveBeenCalledWith('/collections', expect.anything(), {
      query: params,
      signal,
    });
    await getCollection('a/b');
    expect(client.get).toHaveBeenCalledWith('/collections/a%2Fb', expect.anything(), {});
  });

  it('create, change, replace the games of and delete a collection', async () => {
    await createCollection({ title: 'Racing picks', slug: 'racing-picks' });
    expect(client.send).toHaveBeenCalledWith('POST', '/collections', expect.anything(), {
      body: { title: 'Racing picks', slug: 'racing-picks' },
    });
    await updateCollection('a/b', { title: 'Fast', updatedAt: UPDATED_AT });
    expect(client.send).toHaveBeenLastCalledWith('PATCH', '/collections/a%2Fb', expect.anything(), {
      body: { title: 'Fast', updatedAt: UPDATED_AT },
    });
    await replaceCollectionGames('a/b', { gameIds: ['g1'], updatedAt: UPDATED_AT });
    expect(client.send).toHaveBeenLastCalledWith(
      'PUT',
      '/collections/a%2Fb/games',
      expect.anything(),
      { body: { gameIds: ['g1'], updatedAt: UPDATED_AT } },
    );
    await deleteCollection('a/b');
    expect(client.sendWithoutData).toHaveBeenCalledWith('DELETE', '/collections/a%2Fb');
  });
});
