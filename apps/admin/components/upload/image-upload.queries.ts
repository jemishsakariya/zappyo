import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { AdminMediaAssetDetail, UploadLimits } from '@zappyo/validation';

import { getMediaAsset, getUploadLimits, saveMediaAltText } from './image-upload.api';

/** Cache keys of the media assets and the upload limits (kyp/adminpanel/conventions.md section 1). */
export const mediaKeys = {
  all: ['media'] as const,
  detail: (mediaAssetId: string) => [...mediaKeys.all, 'detail', mediaAssetId] as const,
  uploadLimits: ['upload-limits'] as const,
};

/** The limits change only when someone edits the `uploads` settings, so they are kept for five minutes. */
const LIMITS_FRESH_MS = 5 * 60_000;

export function useUploadLimits(): UseQueryResult<UploadLimits> {
  return useQuery({
    queryKey: mediaKeys.uploadLimits,
    queryFn: ({ signal }) => getUploadLimits(signal),
    staleTime: LIMITS_FRESH_MS,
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

/** Saves an asset's alt text and puts the saved asset in the cache. */
export function useSaveMediaAltText(): UseMutationResult<
  AdminMediaAssetDetail,
  Error,
  { mediaAssetId: string; altText: string; updatedAt: string }
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ mediaAssetId, altText, updatedAt }) =>
      saveMediaAltText(mediaAssetId, { altText, updatedAt }),
    onSuccess: (saved) => {
      queryClient.setQueryData(mediaKeys.detail(saved.id), saved);
    },
  });
}
