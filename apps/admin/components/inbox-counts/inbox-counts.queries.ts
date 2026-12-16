'use client';

import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { InboxCountsSchema, type InboxCounts } from '@zappyo/validation';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { useAdminSession } from '@/components/providers/session-provider';
import { apiClient } from '@/services/api-client';

import { hasCountedList, inboxCountKeys } from './counted-lists';

/*
 * `GET /v1/admin/inbox-counts` (P6-AD-08; decision 0028 section 9): what waits in the submissions queue
 * and the two inboxes, for the sidebar badges and the dashboard's "Waiting for you" card. A count is
 * `null` when the admin may not open that list.
 */

/** How often the counts are read again while the panel is open: calm, as nothing here is urgent. */
export const INBOX_COUNTS_REFRESH_MS = 60_000;

/** `GET /inbox-counts`. */
export function getInboxCounts(signal?: AbortSignal): Promise<InboxCounts> {
  return apiClient.get('/inbox-counts', InboxCountsSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * The counts, read when the panel opens, again every minute and on every page change, so a badge follows
 * the work done. Not asked for an admin who may open none of the lists.
 */
export function useInboxCounts(): UseQueryResult<InboxCounts> {
  const { permissions } = useAdminSession();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const shownPath = useRef(pathname);
  const isEnabled = hasCountedList(permissions);

  useEffect(() => {
    if (shownPath.current === pathname) {
      return;
    }
    shownPath.current = pathname;
    if (isEnabled) {
      void queryClient.invalidateQueries({ queryKey: inboxCountKeys.all });
    }
  }, [pathname, isEnabled, queryClient]);

  return useQuery({
    queryKey: inboxCountKeys.all,
    queryFn: ({ signal }) => getInboxCounts(signal),
    enabled: isEnabled,
    refetchInterval: INBOX_COUNTS_REFRESH_MS,
  });
}
