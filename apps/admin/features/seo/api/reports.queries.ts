import type { ListSeoReportQuery, SeoReportItem, SeoReportStatus } from '@zappyo/validation';
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import type { ListResult } from '@/services/api-client';

import { checkReports, getReportStatus, listBrokenLinks, listMissingMetadata } from './reports.api';

/** Cache keys of the SEO reports (kyp/adminpanel/conventions.md section 1). */
export const reportKeys = {
  all: ['seo-reports'] as const,
  lists: () => [...reportKeys.all, 'list'] as const,
  missingMetadata: (params: ListSeoReportQuery) =>
    [...reportKeys.lists(), 'missing-metadata', params] as const,
  brokenLinks: (params: ListSeoReportQuery) =>
    [...reportKeys.lists(), 'broken-links', params] as const,
  status: () => [...reportKeys.all, 'status'] as const,
};

/** How often the status is read while a check runs. */
export const CHECK_POLL_MS = 2_000;
/** How long a check is waited for before the screen stops waiting (the worker may be busy). */
export const CHECK_TIME_LIMIT_MS = 120_000;

/** One page of the missing-metadata report. */
export function useMissingMetadata(
  params: ListSeoReportQuery,
): UseQueryResult<ListResult<SeoReportItem>> {
  return useQuery({
    queryKey: reportKeys.missingMetadata(params),
    queryFn: ({ signal }) => listMissingMetadata(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One page of the broken-links report. */
export function useBrokenLinks(
  params: ListSeoReportQuery,
): UseQueryResult<ListResult<SeoReportItem>> {
  return useQuery({
    queryKey: reportKeys.brokenLinks(params),
    queryFn: ({ signal }) => listBrokenLinks(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** When the reports were last built and what they found. */
export function useReportStatus(): UseQueryResult<SeoReportStatus> {
  return useQuery({
    queryKey: reportKeys.status(),
    queryFn: ({ signal }) => getReportStatus(signal),
  });
}

/** Waits `ms`, or rejects when `signal` aborts (the screen was left). */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('The check is no longer waited for.'));
      },
      { once: true },
    );
  });
}

/**
 * "Check again": asks the worker to build both reports now, then reads the status every few seconds until
 * its `lastCheckedAt` moves on, and reads the report lists again. Resolves `true` when the check finished,
 * `false` when it did not finish within the time limit.
 */
export function useRunReportCheck(): (signal: AbortSignal) => Promise<boolean> {
  const queryClient = useQueryClient();
  return useCallback(
    async (signal: AbortSignal) => {
      const readStatus = {
        queryKey: reportKeys.status(),
        queryFn: ({ signal: request }: { signal: AbortSignal }) => getReportStatus(request),
      };
      const before = await queryClient.ensureQueryData(readStatus);
      await checkReports();
      const deadline = Date.now() + CHECK_TIME_LIMIT_MS;
      while (Date.now() < deadline) {
        await pause(CHECK_POLL_MS, signal);
        const status = await queryClient.fetchQuery({ ...readStatus, staleTime: 0 });
        if (status.lastCheckedAt !== before.lastCheckedAt) {
          await queryClient.invalidateQueries({ queryKey: reportKeys.lists() });
          return true;
        }
      }
      return false;
    },
    [queryClient],
  );
}
