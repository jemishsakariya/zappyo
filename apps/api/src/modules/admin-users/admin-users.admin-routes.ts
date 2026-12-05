/**
 * Admin account routes, `/v1/admin/admin-users…` (kyp/backend/api-design.md, admin-users). HTTP only: the
 * rules are in the service. Every route needs `admin-users.manage`.
 */
import {
  AdminUserParamsSchema,
  AdminUserSchema,
  CreateAdminUserBodySchema,
  dataOf,
  listOf,
  ListAdminUsersQuerySchema,
  UpdateAdminUserBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { AdminUsersService } from './admin-users.service.js';

const TAGS = ['admin-users'];

export function registerAdminUsersRoutes(
  app: ZappyoApp,
  { service }: { service: AdminUsersService },
): void {
  app.get('/v1/admin/admin-users', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'List admin accounts',
      tags: TAGS,
      querystring: ListAdminUsersQuerySchema,
      response: { 200: listOf(AdminUserSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.post('/v1/admin/admin-users', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Create an admin and send the invite link',
      tags: TAGS,
      body: CreateAdminUserBodySchema,
      response: { 201: dataOf(AdminUserSchema) },
    },
    handler: async (request, reply) => {
      const admin = await service.invite(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: admin });
    },
  });

  app.get('/v1/admin/admin-users/:adminUserId', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'One admin account',
      tags: TAGS,
      params: AdminUserParamsSchema,
      response: { 200: dataOf(AdminUserSchema) },
    },
    handler: async (request) => ({ data: await service.get(request.params.adminUserId) }),
  });

  app.patch('/v1/admin/admin-users/:adminUserId', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Change name, roles or active flag (role and status changes end their sessions)',
      tags: TAGS,
      params: AdminUserParamsSchema,
      body: UpdateAdminUserBodySchema,
      response: { 200: dataOf(AdminUserSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.adminUserId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  for (const [action, isActive, summary] of [
    ['disable', false, 'Disable the account and end its sessions'],
    ['enable', true, 'Enable the account'],
  ] as const) {
    app.post(`/v1/admin/admin-users/:adminUserId/${action}`, {
      config: { permission: 'admin-users.manage' },
      schema: {
        summary,
        tags: TAGS,
        params: AdminUserParamsSchema,
        response: { 200: dataOf(AdminUserSchema) },
      },
      handler: async (request) => ({
        data: await service.update(
          requireAdminSession(request),
          request.params.adminUserId,
          { isActive },
          requestContextOf(request),
        ),
      }),
    });
  }

  app.post('/v1/admin/admin-users/:adminUserId/resend-invite', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Email a new invite link to an admin who has not set a password yet',
      tags: TAGS,
      params: AdminUserParamsSchema,
      response: { 200: dataOf(AdminUserSchema) },
    },
    handler: async (request) => ({
      data: await service.resendInvite(
        requireAdminSession(request),
        request.params.adminUserId,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/admin-users/:adminUserId/end-sessions', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Sign an admin out on every device',
      tags: TAGS,
      params: AdminUserParamsSchema,
      response: { 200: dataOf(AdminUserSchema) },
    },
    handler: async (request) => ({
      data: await service.endSessions(
        requireAdminSession(request),
        request.params.adminUserId,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/admin-users/:adminUserId/send-password-reset', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Email an admin a 30-minute link to set a new password',
      tags: TAGS,
      params: AdminUserParamsSchema,
      response: { 200: dataOf(AdminUserSchema) },
    },
    handler: async (request) => ({
      data: await service.sendPasswordReset(
        requireAdminSession(request),
        request.params.adminUserId,
        requestContextOf(request),
      ),
    }),
  });

  app.post('/v1/admin/admin-users/:adminUserId/reset-totp', {
    config: { permission: 'admin-users.manage' },
    schema: {
      summary: 'Turn two-factor off for an admin who lost their phone; ends their sessions',
      tags: TAGS,
      params: AdminUserParamsSchema,
      response: { 200: dataOf(AdminUserSchema) },
    },
    handler: async (request) => ({
      data: await service.resetTwoFactor(
        requireAdminSession(request),
        request.params.adminUserId,
        requestContextOf(request),
      ),
    }),
  });
}
