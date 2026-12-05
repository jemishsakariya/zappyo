import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AdminSessionSummary,
  ChangePasswordBody,
  DisableTwoFactorBody,
  MyProfile,
  PaginationQuery,
  RecoveryCodes,
  RegenerateRecoveryCodesBody,
  TwoFactorStatus,
  UpdateMyProfileBody,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import {
  changeMyPassword,
  disableTwoFactor,
  endMyOtherSessions,
  endMySession,
  getTwoFactorStatus,
  listMySessions,
  regenerateRecoveryCodes,
  updateMyProfile,
} from './auth.api';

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
    mutationFn: (body) => disableTwoFactor(body),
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
    mutationFn: (sessionId) => endMySession(sessionId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.sessions() }),
  });
}

/** Ends every session of mine except this one, then reloads the list. */
export function useEndMyOtherSessions(): UseMutationResult<void, Error, void> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => endMyOtherSessions(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.sessions() }),
  });
}

/** Changes my name. The panel layout reads the session again to show it (`router.refresh()`). */
export function useUpdateMyProfile(): UseMutationResult<MyProfile, Error, UpdateMyProfileBody> {
  return useMutation({ mutationFn: (body) => updateMyProfile(body) });
}

/** Changes my password. My other sessions end, so the list is loaded again. */
export function useChangeMyPassword(): UseMutationResult<void, Error, ChangePasswordBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => changeMyPassword(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.sessions() }),
  });
}

/** Makes ten new recovery codes, then reloads the two-factor status (codes left). */
export function useRegenerateRecoveryCodes(): UseMutationResult<
  RecoveryCodes,
  Error,
  RegenerateRecoveryCodesBody
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => regenerateRecoveryCodes(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: authKeys.twoFactor() }),
  });
}
