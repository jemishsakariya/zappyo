import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AdminSessionSummary,
  DisableTwoFactorBody,
  PaginationQuery,
  TwoFactorStatus,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import { disableTwoFactor, endMySession, getTwoFactorStatus, listMySessions } from './auth.api';

/*
 * Cache keys and hooks for the admin auth routes. Every feature builds its keys with one small factory
 * like this one, so invalidation is predictable (kyp/adminpanel/conventions.md section 1).
 */

export const authKeys = {
  all: ['auth'] as const,
  sessions: () => [...authKeys.all, 'sessions'] as const,
  sessionList: (params: PaginationQuery) => [...authKeys.sessions(), 'list', params] as const,
  twoFactor: () => [...authKeys.all, 'two-factor'] as const,
};

/** Whether two-factor is on for the signed-in admin (My account). */
export function useTwoFactorStatus(): UseQueryResult<TwoFactorStatus> {
  return useQuery({
    queryKey: authKeys.twoFactor(),
    queryFn: ({ signal }) => getTwoFactorStatus(signal),
  });
}

/** Turns two-factor off (with the password), then reloads the status. */
export function useDisableTwoFactor(): UseMutationResult<void, Error, DisableTwoFactorBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: disableTwoFactor,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.twoFactor() }),
  });
}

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
