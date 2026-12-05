import { QueryClient } from '@tanstack/react-query';

import { isApiError } from './api-error';

/*
 * The server-state cache of the admin panel (AD-0007). Defaults are set once here:
 * reads stay fresh for 30 seconds, are retried only when a retry can help, and refresh when the window
 * regains focus; writes are never retried (kyp/adminpanel/conventions.md section 1).
 */

/** How long a loaded answer counts as fresh. */
export const STALE_TIME_MS = 30_000;

/** Retries after the first failed read. */
export const MAX_READ_RETRIES = 2;

/**
 * Whether a failed read should be tried again. Only failures that may pass on their own are retried: no
 * answer, a 5xx, or 429. A `4xx` (signed out, not allowed, not found, invalid) gives the same answer
 * every time.
 */
export function shouldRetryRead(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_READ_RETRIES) {
    return false;
  }
  if (!isApiError(error)) {
    return false;
  }
  return error.status === 0 || error.status === 429 || error.status >= 500;
}

/** 1 s, 2 s, 4 s … at most 8 s between read retries. */
export function readRetryDelay(attempt: number): number {
  return Math.min(1000 * 2 ** attempt, 8000);
}

/** A new cache with the admin defaults. The browser keeps one for the whole session. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        retry: shouldRetryRead,
        retryDelay: readRetryDelay,
        refetchOnWindowFocus: true,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

/**
 * Forgets every loaded answer, at once. Sign-out calls it so no data of the old session stays in memory
 * (kyp/adminpanel/security.md section 5).
 */
export function clearServerState(queryClient: QueryClient): void {
  void queryClient.cancelQueries();
  queryClient.clear();
}
