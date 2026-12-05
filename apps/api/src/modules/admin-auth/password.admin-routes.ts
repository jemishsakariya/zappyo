/**
 * Password routes, `/v1/admin/auth/password/…` (kyp/backend/api-design.md). HTTP only: the rules are in
 * the password service.
 */
import {
  ChangePasswordBodySchema,
  dataOf,
  ForgotPasswordBodySchema,
  ForgotPasswordResultSchema,
  ResetPasswordBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import { setSessionCookie, type SessionCookie } from '../../common/auth/session-cookie.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { PasswordService } from './password.service.js';

export interface PasswordRoutesOptions {
  service: PasswordService;
  cookie: SessionCookie;
  clock: Clock;
}

export function registerPasswordRoutes(
  app: ZappyoApp,
  { service, cookie, clock }: PasswordRoutesOptions,
): void {
  app.post('/v1/admin/auth/password/forgot', {
    config: { permission: 'public', rateLimit: 'password-reset' },
    schema: {
      summary: 'Email a reset link; always gives the same answer',
      tags: ['admin-auth'],
      body: ForgotPasswordBodySchema,
      response: { 200: dataOf(ForgotPasswordResultSchema) },
    },
    handler: async (request, reply) => {
      reply.header('cache-control', 'no-store');
      return { data: await service.forgot(request.body.email, requestContextOf(request)) };
    },
  });

  app.post('/v1/admin/auth/password/reset', {
    config: { permission: 'public', rateLimit: 'admin-login' },
    schema: {
      summary: 'Set a new password with a reset or invite token; ends every session',
      tags: ['admin-auth'],
      body: ResetPasswordBodySchema,
    },
    handler: async (request, reply) => {
      await service.reset(
        { token: request.body.token, password: request.body.password },
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });

  app.post('/v1/admin/auth/password/change', {
    config: { permission: 'authenticated', rateLimit: 'admin-login' },
    schema: {
      summary: 'Change my password; ends my other sessions and gives this one a new token',
      tags: ['admin-auth'],
      body: ChangePasswordBodySchema,
    },
    handler: async (request, reply) => {
      const renewed = await service.change(
        requireAdminSession(request),
        {
          currentPassword: request.body.currentPassword,
          newPassword: request.body.newPassword,
        },
        requestContextOf(request),
      );
      setSessionCookie(
        reply,
        cookie,
        renewed.token,
        (renewed.expiresAt.getTime() - clock.now().getTime()) / 1000,
      );
      return reply.code(204).send();
    },
  });
}
