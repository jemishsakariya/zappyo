import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  PAGE_SIZE_MAX,
  type AdminUser,
  type CreateAdminUserBody,
  type ListAdminUsersQuery,
  type Role,
  type UpdateAdminUserBody,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

import {
  createAdminUser,
  getAdminUser,
  listAdminUsers,
  listRoles,
  runAdminUserAction,
  updateAdminUser,
  type AdminUserAction,
} from './admin-users.api';

/** Cache keys of the admin accounts and roles (kyp/adminpanel/conventions.md section 1). */
export const adminUserKeys = {
  all: ['admin-users'] as const,
  lists: () => [...adminUserKeys.all, 'list'] as const,
  list: (params: ListAdminUsersQuery) => [...adminUserKeys.lists(), params] as const,
  detail: (adminUserId: string) => [...adminUserKeys.all, 'detail', adminUserId] as const,
};

export const roleKeys = {
  all: ['roles'] as const,
  options: () => [...roleKeys.all, 'options'] as const,
};

/** A page of admin accounts for the table; the old page stays while the next one loads. */
export function useAdminUsers(params: ListAdminUsersQuery): UseQueryResult<ListResult<AdminUser>> {
  return useQuery({
    queryKey: adminUserKeys.list(params),
    queryFn: ({ signal }) => listAdminUsers(params, signal),
    placeholderData: keepPreviousData,
  });
}

/** One admin account, for the edit screen. */
export function useAdminUser(adminUserId: string): UseQueryResult<AdminUser> {
  return useQuery({
    queryKey: adminUserKeys.detail(adminUserId),
    queryFn: ({ signal }) => getAdminUser(adminUserId, signal),
  });
}

/** Loads the latest version of an account into the cache (after a stale update) and returns it. */
export function useFetchLatestAdminUser(): (adminUserId: string) => Promise<AdminUser> {
  const queryClient = useQueryClient();
  return (adminUserId) =>
    queryClient.fetchQuery({
      queryKey: adminUserKeys.detail(adminUserId),
      queryFn: ({ signal }) => getAdminUser(adminUserId, signal),
      staleTime: 0,
    });
}

/**
 * Every role, for the role picker. There are only a handful (built-in ones and a few custom ones), so one
 * page of the largest size holds them all.
 */
export function useRoleOptions(): UseQueryResult<Role[]> {
  return useQuery({
    queryKey: roleKeys.options(),
    queryFn: async ({ signal }) =>
      (await listRoles({ page: 1, pageSize: PAGE_SIZE_MAX }, signal)).data,
  });
}

/** Puts a saved account in the cache and marks every list as old. */
function useRememberAdmin(): (admin: AdminUser) => Promise<void> {
  const queryClient = useQueryClient();
  return async (admin) => {
    queryClient.setQueryData(adminUserKeys.detail(admin.id), admin);
    await queryClient.invalidateQueries({ queryKey: adminUserKeys.lists() });
  };
}

export function useCreateAdminUser(): UseMutationResult<AdminUser, Error, CreateAdminUserBody> {
  const remember = useRememberAdmin();
  return useMutation({
    mutationFn: (body: CreateAdminUserBody) => createAdminUser(body),
    onSuccess: remember,
  });
}

export function useUpdateAdminUser(
  adminUserId: string,
): UseMutationResult<AdminUser, Error, UpdateAdminUserBody> {
  const remember = useRememberAdmin();
  return useMutation({
    mutationFn: (body: UpdateAdminUserBody) => updateAdminUser(adminUserId, body),
    onSuccess: remember,
  });
}

/** Disable, enable, reset two-factor, sign out everywhere, send a reset link or a new invite. */
export function useAdminUserAction(): UseMutationResult<
  AdminUser,
  Error,
  { adminUserId: string; action: AdminUserAction }
> {
  const remember = useRememberAdmin();
  return useMutation({
    mutationFn: ({ adminUserId, action }) => runAdminUserAction(adminUserId, action),
    onSuccess: remember,
  });
}
