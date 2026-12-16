import type {
  AdminSeoMetadata,
  AdminSeoSettings,
  SaveAdminSeoSettingsBody,
  SaveSeoMetadataBody,
  SeoMetadataTarget,
  SitemapIndex,
} from '@zappyo/validation';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import {
  getSeoMetadata,
  getSeoSettings,
  getSitemapStatus,
  saveSeoMetadata,
  saveSeoSettings,
} from './seo.api';

/** Cache keys of the SEO screens and cards (kyp/adminpanel/conventions.md section 1). */
export const seoKeys = {
  all: ['seo'] as const,
  allMetadata: () => [...seoKeys.all, 'metadata'] as const,
  metadata: (target: SeoMetadataTarget, entityId: string) =>
    [...seoKeys.allMetadata(), target, entityId] as const,
  settings: () => [...seoKeys.all, 'settings'] as const,
  sitemap: () => [...seoKeys.all, 'sitemap'] as const,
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

/** The `seo` settings group (P4-AD-03). */
export function useSeoSettings(): UseQueryResult<AdminSeoSettings> {
  return useQuery({
    queryKey: seoKeys.settings(),
    queryFn: ({ signal }) => getSeoSettings(signal),
  });
}

/** Reads the SEO settings again, past the cache: after a stale save. */
export function useFetchLatestSeoSettings(): () => Promise<AdminSeoSettings> {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.fetchQuery({
        queryKey: seoKeys.settings(),
        queryFn: ({ signal }) => getSeoSettings(signal),
        staleTime: 0,
      }),
    [queryClient],
  );
}

/**
 * Saves the SEO settings; the answer becomes the cached group. Every page's SEO fields are read again, as
 * their defaults and previews follow the title templates and the default description.
 */
export function useSaveSeoSettings(): UseMutationResult<
  AdminSeoSettings,
  Error,
  SaveAdminSeoSettingsBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => saveSeoSettings(body),
    onSuccess: async (saved) => {
      queryClient.setQueryData(seoKeys.settings(), saved);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: seoKeys.allMetadata() }),
        // The indexing minimums change which category and tag pages the sitemap lists.
        queryClient.invalidateQueries({ queryKey: seoKeys.sitemap() }),
      ]);
    },
  });
}

/** The sitemap status (P4-AD-05): each sitemap's URL count, files and latest change. */
export function useSitemapStatus(): UseQueryResult<SitemapIndex> {
  return useQuery({
    queryKey: seoKeys.sitemap(),
    queryFn: ({ signal }) => getSitemapStatus(signal),
  });
}
