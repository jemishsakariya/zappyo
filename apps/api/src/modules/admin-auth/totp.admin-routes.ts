/**
 * Two-factor routes, `/v1/admin/auth/totp/…` and recovery codes (kyp/backend/api-design.md).
 */
import {
  dataOf,
  RecoveryCodesSchema,
  RegenerateRecoveryCodesBodySchema,
  TotpConfirmBodySchema,
  TotpEnrolmentSchema,
  TotpVerifyBodySchema,
  TotpVerifyResultSchema,
} from '@zappyo/validation';
import type { FastifyReply } from 'fastify';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import { setSessionCookie, type SessionCookie } from '../../common/auth/session-cookie.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { StartedSession } from './admin-sessions.service.js';
import type { TotpService } from './totp.service.js';

export interface TotpRoutesOptions {
  service: TotpService;
  cookie: SessionCookie;
  clock: Clock;
}

export function registerTotpRoutes(
  app: ZappyoApp,
  { service, cookie, clock }: TotpRoutesOptions,
): void {
  /** The session got a new token: the browser must use it from now on. */
  const sendNewToken = (reply: FastifyReply, started: StartedSession): void => {
    setSessionCookie(
      reply,
      cookie,
      started.token,
      (started.expiresAt.getTime() - clock.now().getTime()) / 1000,
    );
  };

  app.post('/v1/admin/auth/totp/enrol', {
    config: { permission: 'any-session' },
    schema: {
      summary: 'Create a two-factor secret; returns it with the otpauth link for the QR code',
      tags: ['admin-auth'],
      response: { 200: dataOf(TotpEnrolmentSchema) },
    },
    handler: async (request, reply) => {
      reply.header('cache-control', 'no-store');
      return { data: await service.enrol(requireAdminSession(request)) };
    },
  });

  app.post('/v1/admin/auth/totp/confirm', {
    config: { permission: 'any-session', rateLimit: 'admin-login' },
    schema: {
      summary: 'Confirm the new secret with a first code; returns the recovery codes once',
      tags: ['admin-auth'],
      body: TotpConfirmBodySchema,
      response: { 200: dataOf(RecoveryCodesSchema) },
    },
    handler: async (request, reply) => {
      const result = await service.confirm(
        requireAdminSession(request),
        request.body.code,
        requestContextOf(request),
      );
      if (result.activated !== null) {
        sendNewToken(reply, result.activated);
      }
      reply.header('cache-control', 'no-store');
      return { data: { recoveryCodes: result.recoveryCodes } };
    },
  });

  app.post('/v1/admin/auth/totp/verify', {
    config: { permission: 'any-session', rateLimit: 'admin-login' },
    schema: {
      summary: 'Check the two-factor code or a recovery code; makes the session full',
      tags: ['admin-auth'],
      body: TotpVerifyBodySchema,
      response: { 200: dataOf(TotpVerifyResultSchema) },
    },
    handler: async (request, reply) => {
      const result = await service.verify(
        requireAdminSession(request),
        request.body.code,
        requestContextOf(request),
      );
      sendNewToken(reply, result.activated);
      reply.header('cache-control', 'no-store');
      return { data: { method: result.method, recoveryCodesLeft: result.recoveryCodesLeft } };
    },
  });

  app.post('/v1/admin/auth/recovery-codes/regenerate', {
    config: { permission: 'authenticated', rateLimit: 'admin-login' },
    schema: {
      summary: 'Replace all recovery codes (needs the password again)',
      tags: ['admin-auth'],
      body: RegenerateRecoveryCodesBodySchema,
      response: { 200: dataOf(RecoveryCodesSchema) },
    },
    handler: async (request, reply) => {
      reply.header('cache-control', 'no-store');
      return {
        data: await service.regenerateRecoveryCodes(
          requireAdminSession(request),
          request.body.password,
          requestContextOf(request),
        ),
      };
    },
  });
}
