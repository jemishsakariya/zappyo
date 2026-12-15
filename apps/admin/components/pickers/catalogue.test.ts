import type { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleCategory } from '@/test/category-samples';
import { sampleTag } from '@/test/tag-samples';

import {
  categoryPathOptions,
  readCategoryTree,
  readPublishedCollections,
  searchTags,
  SHOWN_TAG_MATCHES,
} from './catalogue';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  list: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const ID = '01900000-0000-7000-8000-000000000001';

beforeEach(() => {
  client.get.mockReset().mockResolvedValue([]);
  client.list.mockReset().mockResolvedValue(undefined);
});

describe('the picker calls', () => {
  it('read the whole category tree, each category checked', async () => {
    const signal = new AbortController().signal;
    await readCategoryTree(signal);
    expect(client.get).toHaveBeenCalledWith('/categories', expect.anything(), { signal });
    const schema = client.get.mock.calls[0]?.[1];
    expect(schema?.safeParse([sampleCategory({ id: ID })]).success).toBe(true);
    expect(schema?.safeParse([{ id: 'x' }]).success).toBe(false);
    await readCategoryTree();
    expect(client.get).toHaveBeenLastCalledWith('/categories', expect.anything(), {});
  });

  it('search the tags by name, asking for one more than is shown', async () => {
    const signal = new AbortController().signal;
    await searchTags('puz', signal);
    expect(client.list).toHaveBeenCalledWith('/tags', expect.anything(), {
      query: { q: 'puz', page: 1, pageSize: SHOWN_TAG_MATCHES + 1, sort: 'name' },
      signal,
    });
    expect(client.list.mock.calls[0]?.[1].safeParse(sampleTag({ id: ID })).success).toBe(true);
    // No text: the first tags by name, with no empty `q`.
    await searchTags('');
    expect(client.list).toHaveBeenLastCalledWith('/tags', expect.anything(), {
      query: { page: 1, pageSize: SHOWN_TAG_MATCHES + 1, sort: 'name' },
    });
  });

  it('read the published collections by title, one full page', async () => {
    const signal = new AbortController().signal;
    await readPublishedCollections(signal);
    expect(client.list).toHaveBeenCalledWith('/collections', expect.anything(), {
      query: { status: 'PUBLISHED', page: 1, pageSize: 100, sort: 'title' },
      signal,
    });
    await readPublishedCollections();
    expect(client.list).toHaveBeenLastCalledWith('/collections', expect.anything(), {
      query: { status: 'PUBLISHED', page: 1, pageSize: 100, sort: 'title' },
    });
  });

  it('name each category by its path, in tree order', () => {
    expect(
      categoryPathOptions([
        sampleCategory({ id: 'action', name: 'Action' }),
        sampleCategory({ id: 'shooter', name: 'Shooter', parentId: 'action', depth: 2 }),
        sampleCategory({ id: 'arena', name: 'Arena', parentId: 'shooter', depth: 3 }),
        sampleCategory({ id: 'puzzle', name: 'Puzzle' }),
      ]),
    ).toEqual([
      { value: 'action', label: 'Action' },
      { value: 'shooter', label: 'Action / Shooter' },
      { value: 'arena', label: 'Action / Shooter / Arena' },
      { value: 'puzzle', label: 'Puzzle' },
    ]);
  });
});
