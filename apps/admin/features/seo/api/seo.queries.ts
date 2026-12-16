import type { AdminSeoMetadata, SaveSeoMetadataBody, SeoMetadataTarget } from '@zappyo/validation';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import { getSeoMetadata, saveSeoMetadata } from './seo.api';

/** Cache keys of the SEO screens and cards (kyp/adminpanel/conventions.md section 1). */
export const seoKeys = {
  all: ['seo'] as const,
  metadata: (target: SeoMetadataTarget, entityId: string) =>
    [...seoKeys.all, 'metadata', target, entityId] as const,
};

/** One page's SEO fields, for the SEO card; not read when `enabled` is false (the API would refuse). */
export function useSeoMetadata(
  target: SeoMetadataTarget,
  entityId: string,
  enabled = true,
): UseQueryResult<AdminSeoMetadata> {
  return useQuery({
    queryKey: seoKeys.metadata(target, entityId),
    queryFn: ({ signal }) => getSeoMetadata(target, entityId, signal),
    enabled,
  });
}

/** Reads one page's SEO fields again, past the cache: after a stale save. */
export function useFetchLatestSeoMetadata(): (
  target: SeoMetadataTarget,
  entityId: string,
) => Promise<AdminSeoMetadata> {
  const queryClient = useQueryClient();
  return useCallback(
    (target: SeoMetadataTarget, entityId: string) =>
      queryClient.fetchQuery({
        queryKey: seoKeys.metadata(target, entityId),
        queryFn: ({ signal }) => getSeoMetadata(target, entityId, signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

export type SeoMetadataSave = {
  target: SeoMetadataTarget;
  entityId: string;
  body: SaveSeoMetadataBody;
};

/**
 * Saves one page's SEO fields; the answer becomes the cached copy. The item's own caches are the host's
 * business (`onSaved` of the card): the index switch shows in its list.
 */
export function useSaveSeoMetadata(): UseMutationResult<AdminSeoMetadata, Error, SeoMetadataSave> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ target, entityId, body }) => saveSeoMetadata(target, entityId, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(seoKeys.metadata(saved.entityType, saved.entityId), saved);
    },
  });
}
