/**
 * Admin sign-in routes, `/v1/admin/auth/…` (kyp/backend/api-design.md). HTTP only: the rules are in the
 * service. Two-factor routes are added by P1-BE-14, password routes by P1-BE-20.
 */
import {
  AdminCurrentSessionSchema,
  AdminLoginBodySchema,
  AdminLoginResultSchema,
  AdminSessionParamsSchema,
  AdminSessionSummarySchema,
  dataOf,
  listOf,
  MyProfileSchema,
  PaginationQuerySchema,
  UpdateMyProfileBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import {
  clearSessionCookie,
  setSessionCookie,
  type SessionCookie,
} from '../../common/auth/session-cookie.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdminAuthService } from './admin-auth.service.js';

export interface AdminAuthRoutesOptions {
  service: AdminAuthService;
  cookie: SessionCookie;
  clock: Clock;
}

export function registerAdminAuthRoutes(
  app: ZappyoApp,
  { service, cookie, clock }: AdminAuthRoutesOptions,
): void {
  app.post('/v1/admin/auth/login', {
    config: { permission: 'public', rateLimit: 'admin-login' },
    schema: {
      summary:
        'Check email and password; starts a full session, or one that waits for the code when two-factor is on',
      tags: ['admin-auth'],
      body: AdminLoginBodySchema,
      response: { 200: dataOf(AdminLoginResultSchema) },
    },
    handler: async (request, reply) => {
      const result = await service.login(
        { email: request.body.email, password: request.body.password },
        requestContextOf(request),
      );
      const maxAge = (result.expiresAt.getTime() - clock.now().getTime()) / 1000;
      setSessionCookie(reply, cookie, result.token, maxAge);
      reply.header('cache-control', 'no-store');
      return { data: { next: result.next } };
    },
  });

  app.get('/v1/admin/auth/session', {
    config: { permission: 'any-session' },
    schema: {
      summary: 'The signed-in admin, roles, permissions and the CSRF token',
      tags: ['admin-auth'],
      response: { 200: dataOf(AdminCurrentSessionSchema) },
    },
    handler: (request, reply) => {
      const session = requireAdminSession(request);
      reply.header('cache-control', 'no-store');
      return { data: service.currentSession(session, request.adminSessionToken ?? '') };
    },
  });

  app.post('/v1/admin/auth/logout', {
    config: { permission: 'any-session' },
    schema: { summary: 'End this session', tags: ['admin-auth'] },
    handler: async (request, reply) => {
      await service.logout(requireAdminSession(request), requestContextOf(request));
      clearSessionCookie(reply, cookie);
      return reply.code(204).send();
    },
  });

  app.get('/v1/admin/auth/sessions', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'My open sessions',
      tags: ['admin-auth'],
      querystring: PaginationQuerySchema,
      response: { 200: listOf(AdminSessionSummarySchema) },
    },
    handler: async (request, reply) => {
      reply.header('cache-control', 'no-store');
      return service.listSessions(requireAdminSession(request), request.query);
    },
  });

  app.post('/v1/admin/auth/sessions/end-others', {
    config: { permission: 'authenticated' },
    schema: { summary: 'End all my sessions except this one', tags: ['admin-auth'] },
    handler: async (request, reply) => {
      await service.endOtherSessions(requireAdminSession(request), requestContextOf(request));
      return reply.code(204).send();
    },
  });

  app.patch('/v1/admin/auth/profile', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'Change my name',
      tags: ['admin-auth'],
      body: UpdateMyProfileBodySchema,
      response: { 200: dataOf(MyProfileSchema) },
    },
    handler: async (request) => ({
      data: await service.updateProfile(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/auth/sessions/:sessionId', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'End one of my sessions',
      tags: ['admin-auth'],
      params: AdminSessionParamsSchema,
    },
    handler: async (request, reply) => {
      await service.endSession(
        requireAdminSession(request),
        request.params.sessionId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}
