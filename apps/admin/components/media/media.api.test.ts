import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteMediaAsset, getMediaAsset, listMedia, updateMediaAsset } from './media.api';

const client = vi.hoisted(() => ({
  get: vi.fn<(path: string, schema: unknown, options: unknown) => Promise<unknown>>(),
  list: vi.fn<(path: string, schema: unknown, options: unknown) => Promise<unknown>>(),
  send: vi.fn<
    (method: string, path: string, schema: unknown, options: unknown) => Promise<unknown>
  >(),
  sendWithoutData: vi.fn<(method: string, path: string) => Promise<void>>(),
}));
vi.mock('@/services/api-client', () => ({ apiClient: client }));

beforeEach(() => {
  for (const mock of Object.values(client)) {
    mock.mockReset().mockResolvedValue(undefined);
  }
});

describe('the media calls', () => {
  it('list the library with the query', async () => {
    const signal = new AbortController().signal;
    const params = { page: 2, pageSize: 24, sort: '-createdAt', q: 'rocket' } as const;
    await listMedia(params, signal);
    expect(client.list).toHaveBeenCalledWith('/media', expect.anything(), {
      query: params,
      signal,
    });
    await listMedia(params);
    expect(client.list).toHaveBeenLastCalledWith('/media', expect.anything(), { query: params });
  });

  it('read one asset, with its id made safe for the path', async () => {
    const signal = new AbortController().signal;
    await getMediaAsset('a/b', signal);
    expect(client.get).toHaveBeenLastCalledWith('/media/a%2Fb', expect.anything(), { signal });
    await getMediaAsset('media-1');
    expect(client.get).toHaveBeenLastCalledWith('/media/media-1', expect.anything(), {});
  });

  it('save the alt text and title, and delete', async () => {
    const body = { altText: 'A rocket', title: 'Rocket', updatedAt: '2026-12-06T10:00:00.000Z' };
    await updateMediaAsset('media-1', body);
    expect(client.send).toHaveBeenCalledWith('PATCH', '/media/media-1', expect.anything(), {
      body,
    });
    await deleteMediaAsset('media-1');
    expect(client.sendWithoutData).toHaveBeenCalledWith('DELETE', '/media/media-1');
  });
});
