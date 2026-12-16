/**
 * Player account routes, `/v1/auth/…` (kyp/backend/api-design.md, player auth). HTTP only: the rules are in
 * the player-auth service. Routes that read the player session declare `config.player`
 * (`common/auth/player-session.ts`); the rest never look at the cookie.
 */
import {
  dataOf,
  PlayerAuthMessageSchema,
  PlayerChangePasswordBodySchema,
  PlayerCurrentSessionSchema,
  PlayerForgotPasswordBodySchema,
  PlayerLoginBodySchema,
  PlayerRegisterBodySchema,
  PlayerResetPasswordBodySchema,
  PlayerSchema,
  VerifyEmailBodySchema,
} from '@zappyo/validation';
import { z } from 'zod';

import { requirePlayerSession } from '../../common/auth/player-session.js';
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
  type SessionCookie,
} from '../../common/auth/session-cookie.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { PlayerAuthService } from './player-auth.service.js';
import type { StartedPlayerSession } from './player-sessions.service.js';

export interface PlayerAuthRoutesOptions {
  service: PlayerAuthService;
  cookie: SessionCookie;
  clock: Clock;
}

/** What login answers: the player and the CSRF token of the new session. */
const LoginResultSchema = z.object({ player: PlayerSchema, csrfToken: z.string() });

export function registerPlayerAuthRoutes(
  app: ZappyoApp,
  { service, cookie, clock }: PlayerAuthRoutesOptions,
): void {
  const setCookieFor = (
    reply: Parameters<typeof setSessionCookie>[0],
    started: StartedPlayerSession,
  ): void => {
    setSessionCookie(
      reply,
      cookie,
      started.token,
      (started.expiresAt.getTime() - clock.now().getTime()) / 1000,
    );
  };

  app.post('/v1/auth/register', {
    config: { rateLimit: 'register', botCheck: true },
    schema: {
      summary: 'Create a player account and email a confirmation link; one answer for every email',
      tags: ['player-auth'],
      body: PlayerRegisterBodySchema,
      response: { 202: dataOf(PlayerAuthMessageSchema) },
    },
    handler: async (request, reply) => {
      reply.header('cache-control', 'no-store');
      const answer = await service.register(request.body, requestContextOf(request));
      return reply.code(202).send({ data: answer });
    },
  });

  // No own rate limit: the token has 256 random bits, and the global public limit applies.
  app.post('/v1/auth/verify-email', {
    schema: {
      summary: 'Confirm the email with the token from the link',
      tags: ['player-auth'],
      body: VerifyEmailBodySchema,
    },
    handler: async (request, reply) => {
      await service.verifyEmail(request.body.token);
      return reply.code(204).send();
    },
  });

  app.post('/v1/auth/verify-email/resend', {
    config: { player: 'required', rateLimit: 'email-resend' },
    schema: {
      summary: 'Email me a new confirmation link (nothing happens when my email is confirmed)',
      tags: ['player-auth'],
    },
    handler: async (request, reply) => {
      await service.resendVerification(requirePlayerSession(request), requestContextOf(request));
      return reply.code(204).send();
    },
  });

  app.post('/v1/auth/login', {
    config: { rateLimit: 'player-login' },
    schema: {
      summary: 'Log in; starts a session and sets the session cookie',
      tags: ['player-auth'],
      body: PlayerLoginBodySchema,
      response: { 200: dataOf(LoginResultSchema) },
    },
    handler: async (request, reply) => {
      reply.header('cache-control', 'no-store');
      const { session, current } = await service.login(request.body, requestContextOf(request));
      // A session this browser already had is replaced, not left open.
      const previousToken = readSessionToken(request, cookie);
      if (previousToken !== null) {
        await service.endSessionOfToken(previousToken);
      }
      setCookieFor(reply, session);
      return { data: current };
    },
  });

  app.get('/v1/auth/session', {
    config: { player: 'optional' },
    schema: {
      summary: 'The logged-in player and the CSRF token, or null for both',
      tags: ['player-auth'],
      response: { 200: dataOf(PlayerCurrentSessionSchema) },
    },
    handler: (request) => ({
      data: service.currentSession(request.playerSession, request.playerSessionToken),
    }),
  });

  app.post('/v1/auth/logout', {
    config: { player: 'optional' },
    schema: { summary: 'Log out of this browser', tags: ['player-auth'] },
    handler: async (request, reply) => {
      if (request.playerSession !== null) {
        await service.logout(request.playerSession);
      }
      clearSessionCookie(reply, cookie);
      return reply.code(204).send();
    },
  });

  app.post('/v1/auth/logout-everywhere', {
    config: { player: 'required' },
    schema: { summary: 'Log out of every browser and device', tags: ['player-auth'] },
    handler: async (request, reply) => {
      await service.logoutEverywhere(requirePlayerSession(request));
      clearSessionCookie(reply, cookie);
      return reply.code(204).send();
    },
  });

  app.post('/v1/auth/password/forgot', {
    config: { rateLimit: 'password-reset' },
    schema: {
      summary: 'Email a link to set a new password; one answer for every email',
      tags: ['player-auth'],
      body: PlayerForgotPasswordBodySchema,
      response: { 200: dataOf(PlayerAuthMessageSchema) },
    },
    handler: async (request, reply) => {
      reply.header('cache-control', 'no-store');
      return {
        data: await service.forgotPassword(request.body.email, requestContextOf(request)),
      };
    },
  });

  app.post('/v1/auth/password/reset', {
    config: { rateLimit: 'player-login' },
    schema: {
      summary: 'Set a new password with the token from the link; logs out everywhere',
      tags: ['player-auth'],
      body: PlayerResetPasswordBodySchema,
    },
    handler: async (request, reply) => {
      await service.resetPassword(request.body);
      return reply.code(204).send();
    },
  });

  app.post('/v1/auth/password/change', {
    config: { player: 'required', rateLimit: 'player-login' },
    schema: {
      summary: 'Change my password; logs out my other sessions and gives this one a new token',
      tags: ['player-auth'],
      body: PlayerChangePasswordBodySchema,
    },
    handler: async (request, reply) => {
      const renewed = await service.changePassword(requirePlayerSession(request), request.body);
      setCookieFor(reply, renewed);
      return reply.code(204).send();
    },
  });
}
