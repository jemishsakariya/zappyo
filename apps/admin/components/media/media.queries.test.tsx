import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type {
  AdminMediaAsset,
  AdminMediaAssetDetail,
  ListMediaQuery,
  UpdateMediaAssetBody,
} from '@zappyo/validation';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ListResult } from '@/services/api-client';
import { createQueryClient } from '@/services/query-client';
import { pageOf } from '@/test/admin-users-samples';
import { sampleMedia, sampleMediaDetail } from '@/test/media-samples';

import {
  mediaKeys,
  useDeleteMediaAsset,
  useMediaAsset,
  useMediaList,
  useUpdateMediaAsset,
} from './media.queries';

const api = vi.hoisted(() => ({
  listMedia: vi.fn<(params: ListMediaQuery) => Promise<ListResult<AdminMediaAsset>>>(),
  getMediaAsset: vi.fn<(id: string) => Promise<AdminMediaAssetDetail>>(),
  updateMediaAsset:
    vi.fn<(id: string, body: UpdateMediaAssetBody) => Promise<AdminMediaAssetDetail>>(),
  deleteMediaAsset: vi.fn<(id: string) => Promise<void>>(),
}));
vi.mock('./media.api', () => api);

const FIRST_PAGE: ListMediaQuery = { page: 1, pageSize: 24, sort: '-createdAt' };

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }): ReactNode {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function listIsStale(): boolean {
  return client.getQueryState(mediaKeys.list(FIRST_PAGE))?.isInvalidated === true;
}

beforeEach(() => {
  client = createQueryClient();
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
});

describe('the media queries', () => {
  it('keeps the shown page while the next one loads', async () => {
    api.listMedia.mockResolvedValueOnce(pageOf([sampleMedia()]));
    const { result, rerender } = renderHook((params: ListMediaQuery) => useMediaList(params), {
      wrapper,
      initialProps: FIRST_PAGE,
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    api.listMedia.mockReturnValueOnce(new Promise(() => undefined));
    rerender({ ...FIRST_PAGE, page: 2 });
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.data.map((asset) => asset.id)).toEqual(['media-1']);
  });

  it('asks for no asset when none is open', () => {
    const { result } = renderHook(() => useMediaAsset(null), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(api.getMediaAsset).not.toHaveBeenCalled();
  });

  it('puts a saved asset in the cache and marks the lists stale', async () => {
    client.setQueryData(mediaKeys.list(FIRST_PAGE), pageOf([sampleMedia()]));
    const saved = sampleMediaDetail({ title: 'Big rocket' });
    api.updateMediaAsset.mockResolvedValue(saved);
    const { result } = renderHook(() => useUpdateMediaAsset(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        mediaAssetId: 'media-1',
        body: { title: 'Big rocket', updatedAt: saved.updatedAt },
      }),
    );
    expect(client.getQueryData(mediaKeys.detail('media-1'))).toEqual(saved);
    expect(listIsStale()).toBe(true);
  });

  it('drops a deleted asset from the cache and marks the lists stale', async () => {
    client.setQueryData(mediaKeys.list(FIRST_PAGE), pageOf([sampleMedia()]));
    client.setQueryData(mediaKeys.detail('media-1'), sampleMediaDetail());
    api.deleteMediaAsset.mockResolvedValue(undefined);
    const { result } = renderHook(() => useDeleteMediaAsset(), { wrapper });
    await act(() => result.current.mutateAsync('media-1'));
    expect(api.deleteMediaAsset).toHaveBeenCalledWith('media-1');
    expect(client.getQueryData(mediaKeys.detail('media-1'))).toBeUndefined();
    expect(listIsStale()).toBe(true);
  });
});
