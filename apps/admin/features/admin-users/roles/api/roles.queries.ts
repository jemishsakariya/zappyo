import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  PAGE_SIZE_MAX,
  type CreateRoleBody,
  type PaginationQuery,
  type Role,
  type UpdateRoleBody,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import { createRole, deleteRole, listRoles, updateRole } from './roles.api';

/*
 * Roles are a short list (eight built-in ones and a few custom ones), so the role picker and the role
 * editor read one page of the largest size. The API has no "one role" route.
 */

const ALL_ROLES: PaginationQuery = { page: 1, pageSize: PAGE_SIZE_MAX };

export const roleKeys = {
  all: ['roles'] as const,
  list: (params: PaginationQuery) => [...roleKeys.all, 'list', params] as const,
};

async function allRoles(signal?: AbortSignal): Promise<Role[]> {
  return (await listRoles(ALL_ROLES, signal)).data;
}

/** A page of roles for the table. */
export function useRoles(params: PaginationQuery): UseQueryResult<ListResult<Role>> {
  return useQuery({
    queryKey: roleKeys.list(params),
    queryFn: ({ signal }) => listRoles(params, signal),
  });
}

/** Every role: the role picker of the admin form. */
export function useAllRoles(): UseQueryResult<Role[]> {
  return useQuery({
    queryKey: roleKeys.list(ALL_ROLES),
    queryFn: ({ signal }) => allRoles(signal),
  });
}

/** One role, or `null` when it does not exist (any more). */
export function useRole(roleId: string): UseQueryResult<Role | null> {
  return useQuery({
    queryKey: roleKeys.list(ALL_ROLES),
    queryFn: ({ signal }) => allRoles(signal),
    select: (roles) => roles.find((role) => role.id === roleId) ?? null,
  });
}

/** Loads every role again (after a stale update) and returns this one, or `null`. */
export function useFetchLatestRole(): (roleId: string) => Promise<Role | null> {
  const queryClient = useQueryClient();
  return async (roleId) => {
    const roles = await queryClient.fetchQuery({
      queryKey: roleKeys.list(ALL_ROLES),
      queryFn: ({ signal }) => allRoles(signal),
      staleTime: 0,
    });
    return roles.find((role) => role.id === roleId) ?? null;
  };
}

/** After any change, every role list and the role picker load again. */
function useForgetRoles(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: roleKeys.all });
}

export function useCreateRole(): UseMutationResult<Role, Error, CreateRoleBody> {
  const forget = useForgetRoles();
  return useMutation({ mutationFn: (body: CreateRoleBody) => createRole(body), onSuccess: forget });
}

export function useUpdateRole(roleId: string): UseMutationResult<Role, Error, UpdateRoleBody> {
  const forget = useForgetRoles();
  return useMutation({
    mutationFn: (body: UpdateRoleBody) => updateRole(roleId, body),
    onSuccess: forget,
  });
}

export function useDeleteRole(): UseMutationResult<void, Error, string> {
  const forget = useForgetRoles();
  return useMutation({ mutationFn: (roleId: string) => deleteRole(roleId), onSuccess: forget });
}
