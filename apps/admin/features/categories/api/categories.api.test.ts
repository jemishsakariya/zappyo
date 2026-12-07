import type { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleCategory } from '@/test/category-samples';

import {
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  mergeCategory,
  reorderCategories,
  updateCategory,
} from './categories.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
  sendWithoutData: vi.fn<(method: string, path: string, options: unknown) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the category calls', () => {
  it('read the whole tree as a list of categories', async () => {
    const signal = new AbortController().signal;
    await listCategories(signal);
    expect(client.get).toHaveBeenCalledWith('/categories', expect.anything(), { signal });
    await listCategories();
    expect(client.get).toHaveBeenLastCalledWith('/categories', expect.anything(), {});

    const schema = client.get.mock.calls[0]?.[1];
    expect(
      schema?.safeParse([sampleCategory({ id: '01900000-0000-7000-8000-000000000001' })]).success,
    ).toBe(true);
    expect(schema?.safeParse(sampleCategory()).success).toBe(false);
  });

  it('read one category, with its id made safe for the path, and create one', async () => {
    const signal = new AbortController().signal;
    await getCategory('a/b', signal);
    expect(client.get).toHaveBeenCalledWith('/categories/a%2Fb', expect.anything(), { signal });
    const body = { name: 'Kart', parentId: null };
    await createCategory(body);
    expect(client.send).toHaveBeenCalledWith('POST', '/categories', expect.anything(), { body });
    expect(
      client.send.mock.calls[0]?.[2].safeParse(
        sampleCategory({ id: '01900000-0000-7000-8000-000000000001' }),
      ).success,
    ).toBe(true);
  });

  it('change one category, with its id made safe for the path', async () => {
    const body = { isVisible: false, updatedAt: '2026-11-02T10:00:00.000Z' };
    await updateCategory('a/b', body);
    expect(client.send).toHaveBeenCalledWith('PATCH', '/categories/a%2Fb', expect.anything(), {
      body,
    });
  });

  it('save the order of one parent, and read back the whole tree', async () => {
    const body = { parentId: null, orderedIds: ['x', 'y'] };
    await reorderCategories(body);
    expect(client.send).toHaveBeenCalledWith('PUT', '/categories/order', expect.anything(), {
      body,
    });
    const schema = client.send.mock.calls[0]?.[2];
    expect(schema?.safeParse([]).success).toBe(true);
    expect(schema?.safeParse({ data: [] }).success).toBe(false);
  });

  it('delete a category, sending the receiving category only when there is one', async () => {
    await deleteCategory('a/b', null);
    expect(client.sendWithoutData).toHaveBeenCalledWith('DELETE', '/categories/a%2Fb', {
      query: { targetCategoryId: null },
    });
    await deleteCategory('a', 'b');
    expect(client.sendWithoutData).toHaveBeenLastCalledWith('DELETE', '/categories/a', {
      query: { targetCategoryId: 'b' },
    });
  });

  it('merge a category into another and read back the target', async () => {
    await mergeCategory('a/b', { targetCategoryId: 'c' });
    expect(client.send).toHaveBeenCalledWith('POST', '/categories/a%2Fb/merge', expect.anything(), {
      body: { targetCategoryId: 'c' },
    });
  });
});
