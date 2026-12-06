import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AdminMediaAsset,
  AdminMediaAssetDetail,
  ListMediaQuery,
  UpdateMediaAssetBody,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import { deleteMediaAsset, getMediaAsset, listMedia, updateMediaAsset } from './media.api';

/** Cache keys of the media library (kyp/adminpanel/conventions.md section 1). */
export const mediaKeys = {
  all: ['media'] as const,
  lists: () => [...mediaKeys.all, 'list'] as const,
  list: (params: ListMediaQuery) => [...mediaKeys.lists(), params] as const,
  detail: (mediaAssetId: string) => [...mediaKeys.all, 'detail', mediaAssetId] as const,
};

/** A page of the library; the old page stays while the next one loads. */
export function useMediaList(params: ListMediaQuery): UseQueryResult<ListResult<AdminMediaAsset>> {
  return useQuery({
    queryKey: mediaKeys.list(params),
    queryFn: ({ signal }) => listMedia(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One media asset; `null` asks for nothing. */
export function useMediaAsset(mediaAssetId: string | null): UseQueryResult<AdminMediaAssetDetail> {
  return useQuery({
    queryKey: mediaKeys.detail(mediaAssetId ?? ''),
    queryFn: ({ signal }) => getMediaAsset(mediaAssetId ?? '', signal),
    enabled: mediaAssetId !== null,
  });
}

/** Saves alt text or title; the saved asset goes into the cache and the lists load again. */
export function useUpdateMediaAsset(): UseMutationResult<
  AdminMediaAssetDetail,
  Error,
  { mediaAssetId: string; body: UpdateMediaAssetBody }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mediaAssetId, body }) => updateMediaAsset(mediaAssetId, body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(mediaKeys.detail(saved.id), saved);
      await queryClient.invalidateQueries({ queryKey: mediaKeys.lists() });
    },
  });
}

/** Deletes an unused asset; it leaves the cache and the lists load again. */
export function useDeleteMediaAsset(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mediaAssetId) => deleteMediaAsset(mediaAssetId),
    onSuccess: async (_nothing, mediaAssetId) => {
      queryClient.removeQueries({ queryKey: mediaKeys.detail(mediaAssetId) });
      await queryClient.invalidateQueries({ queryKey: mediaKeys.lists() });
    },
  });
}
