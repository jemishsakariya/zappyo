/**
 * Role and permission routes, `/v1/admin/roles…` and `/v1/admin/permissions` (kyp/backend/api-design.md,
 * admin-users). Every route needs `admin-users.manage`.
 */
import {
  CreateRoleBodySchema,
  dataOf,
  listOf,
  PaginationQuerySchema,
  PermissionInfoSchema,
  RoleParamsSchema,
  RoleSchema,
  UpdateRoleBodySchema,
} from '@zappyo/validation';
import { z } from 'zod';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { RolesService } from './roles.service.js';

const TAGS = ['admin-users'];

export function registerRolesRoutes(app: ZappyoApp, { service }: { service: RolesService }): void {
  app.get('/v1/admin/roles', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'List roles with their permissions',
      tags: TAGS,
      querystring: PaginationQuerySchema,
      response: { 200: listOf(RoleSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.post('/v1/admin/roles', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Create a custom role',
      tags: TAGS,
      body: CreateRoleBodySchema,
      response: { 201: dataOf(RoleSchema) },
    },
    handler: async (request, reply) => {
      const role = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: role });
    },
  });

  app.patch('/v1/admin/roles/:roleId', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Rename a role or change its permissions',
      tags: TAGS,
      params: RoleParamsSchema,
      body: UpdateRoleBodySchema,
      response: { 200: dataOf(RoleSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.roleId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/roles/:roleId', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Delete a custom role that nobody holds',
      tags: TAGS,
      params: RoleParamsSchema,
    },
    handler: async (request, reply) => {
      await service.delete(
        requireAdminSession(request),
        request.params.roleId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.get('/v1/admin/permissions', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'The fixed permission list (a short, fixed list: not paginated)',
      tags: TAGS,
      response: { 200: dataOf(z.array(PermissionInfoSchema)) },
    },
    handler: () => ({ data: service.permissions() }),
  });
}
