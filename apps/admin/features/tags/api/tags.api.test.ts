import type { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleTag } from '@/test/tag-samples';

import { createTag, deleteTag, listTags, mergeTag, updateTag } from './tags.api';

const client = vi.hoisted(() => ({
  list: vi.fn<(path: string, schema: z.ZodType, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: z.ZodType, options: unknown) => Promise<unknown>
  >(),
  sendWithoutData: vi.fn<(method: string, path: string, options?: unknown) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

const TAG_ID = '01900000-0000-7000-8000-000000000001';

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the tag calls', () => {
  it('read a page of tags with the search and sort as the query', async () => {
    const signal = new AbortController().signal;
    const params = { page: 2, pageSize: 24, q: 'puz', sort: '-gamesCount' as const };
    await listTags(params, signal);
    expect(client.list).toHaveBeenCalledWith('/tags', expect.anything(), { query: params, signal });
    await listTags(params);
    expect(client.list).toHaveBeenLastCalledWith('/tags', expect.anything(), { query: params });
    // Each item is checked as a tag.
    const schema = client.list.mock.calls[0]?.[1];
    expect(schema?.safeParse(sampleTag({ id: TAG_ID })).success).toBe(true);
    expect(schema?.safeParse({ id: TAG_ID }).success).toBe(false);
  });

  it('create a tag and change one, with its id made safe for the path', async () => {
    const body = { name: 'Two players' };
    await createTag(body);
    expect(client.send).toHaveBeenCalledWith('POST', '/tags', expect.anything(), { body });
    expect(client.send.mock.calls[0]?.[2].safeParse(sampleTag({ id: TAG_ID })).success).toBe(true);

    const change = { name: 'Duo', updatedAt: '2026-11-02T10:00:00.000Z' };
    await updateTag('a/b', change);
    expect(client.send).toHaveBeenLastCalledWith('PATCH', '/tags/a%2Fb', expect.anything(), {
      body: change,
    });
  });

  it('merge a tag into another and delete one', async () => {
    await mergeTag('a/b', { targetTagId: TAG_ID });
    expect(client.send).toHaveBeenCalledWith('POST', '/tags/a%2Fb/merge', expect.anything(), {
      body: { targetTagId: TAG_ID },
    });
    expect(client.send.mock.calls[0]?.[2].safeParse(sampleTag({ id: TAG_ID })).success).toBe(true);
    await deleteTag('a/b');
    expect(client.sendWithoutData).toHaveBeenCalledWith('DELETE', '/tags/a%2Fb');
  });
});
