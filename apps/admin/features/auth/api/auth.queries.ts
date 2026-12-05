import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { AdminSessionSummary, PaginationQuery } from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import { endMySession, listMySessions } from './auth.api';

/*
 * Cache keys and hooks for the admin auth routes. Every feature builds its keys with one small factory
 * like this one, so invalidation is predictable (kyp/adminpanel/conventions.md section 1).
 */

export const authKeys = {
  all: ['auth'] as const,
  sessions: () => [...authKeys.all, 'sessions'] as const,
  sessionList: (params: PaginationQuery) => [...authKeys.sessions(), 'list', params] as const,
};

/** The signed-in admin's open sessions (used by `/account`). */
export function useMySessions(
  params: PaginationQuery,
): UseQueryResult<ListResult<AdminSessionSummary>> {
  return useQuery({
    queryKey: authKeys.sessionList(params),
    queryFn: ({ signal }) => listMySessions(params, signal),
  });
}

/** Ends one of my sessions, then reloads the list. */
export function useEndMySession(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: endMySession,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.sessions() }),
  });
}
