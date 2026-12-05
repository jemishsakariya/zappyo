import {
  RoleSchema,
  type CreateRoleBody,
  type PaginationQuery,
  type Role,
  type UpdateRoleBody,
} from '@zappyo/validation';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the role routes (kyp/backend/api-design.md, admin-users). The hooks that cache them are in
 * roles.queries.ts.
 */

function rolePath(roleId: string): string {
  return `/roles/${encodeURIComponent(roleId)}`;
}

/** `GET /roles`: a page of roles with their permissions and how many admins hold each. */
export function listRoles(
  params: PaginationQuery,
  signal?: AbortSignal,
): Promise<ListResult<Role>> {
  return apiClient.list('/roles', RoleSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `POST /roles`: a custom role. */
export function createRole(body: CreateRoleBody): Promise<Role> {
  return apiClient.send('POST', '/roles', RoleSchema, { body });
}

/** `PATCH /roles/:roleId`: name, description or permissions, with the `updatedAt` the form loaded. */
export function updateRole(roleId: string, body: UpdateRoleBody): Promise<Role> {
  return apiClient.send('PATCH', rolePath(roleId), RoleSchema, { body });
}

/** `DELETE /roles/:roleId`: a custom role that nobody holds. */
export function deleteRole(roleId: string): Promise<void> {
  return apiClient.sendWithoutData('DELETE', rolePath(roleId));
}
