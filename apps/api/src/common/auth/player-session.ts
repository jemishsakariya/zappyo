/**
 * Player sessions on the request (kyp/backend/auth-and-permissions.md sections 1 and 11, decision BE-0020).
 * A player route says whether it needs a signed-in player in `config.player`:
 *
 * | Value | Meaning |
 * |---|---|
 * | `'required'` | Only a signed-in player (`401 UNAUTHENTICATED` otherwise). Every `/v1/me/` route. |
 * | `'optional'` | Anyone; the player is on the request when signed in (the session read, logout). |
 * | left out | The player cookie is not read at all (every other public route). |
 *
 * Only the player cookie is read, and only on routes outside `/v1/admin/`: an admin cookie means nothing
 * here, and a player cookie means nothing on an admin route. Answers of routes that read the session are
 * `Cache-Control: no-store`. Startup check: a `/v1/me/` route without `player: 'required'` stops the API.
 */
import type { PlayerPreferences } from '@zappyo/validation';
import type { FastifyInstance } from 'fastify';

import { ForbiddenError, UnauthenticatedError } from '../errors/index.js';
import { isAdminRoute } from './permission-guard.js';
import { readSessionToken, type SessionCookie } from './session-cookie.js';

export type PlayerRouteAccess = 'required' | 'optional';

export interface PlayerSessionContext {
  readonly sessionId: string;
  readonly playerUserId: string;
  readonly email: string;
  readonly displayName: string;
  readonly isEmailVerified: boolean;
  /** What the player chose on the website (decision BE-0024). */
  readonly preferences: PlayerPreferences;
  /** SHA-256 of the session's CSRF token. */
  readonly csrfTokenHash: string;
  readonly expiresAt: Date;
}

export interface PlayerSessionAuthenticator {
  /** The session for a raw cookie token, or `null` when it is unknown, ended, expired or its player is gone. */
  authenticate(token: string): Promise<PlayerSessionContext | null>;
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Whether this public route reads the player session (see `player-session.ts`). */
    player?: PlayerRouteAccess;
  }
  interface FastifyRequest {
    /** The checked player session, or `null`. Set only on routes that declare `config.player`. */
    playerSession: PlayerSessionContext | null;
    /** The raw session token from the cookie, when the session is valid. */
    playerSessionToken: string | null;
  }
}

export function isPlayerOnlyRoute(path: string): boolean {
  return path === '/v1/me' || path.startsWith('/v1/me/');
}

/** The request's player, for handlers on routes that require one. */
export function requirePlayerSession(request: {
  playerSession: PlayerSessionContext | null;
}): PlayerSessionContext {
  if (request.playerSession === null) {
    throw new UnauthenticatedError('UNAUTHENTICATED', 'Please log in.');
  }
  return request.playerSession;
}

/**
 * The request's player, for the features that need a confirmed email (cloud favorites, saved progress):
 * `403 EMAIL_NOT_VERIFIED` until the player opens the link in the confirmation email.
 */
export function requireVerifiedPlayer(request: {
  playerSession: PlayerSessionContext | null;
}): PlayerSessionContext {
  const session = requirePlayerSession(request);
  if (!session.isEmailVerified) {
    throw new ForbiddenError(
      'EMAIL_NOT_VERIFIED',
      'Confirm your email first: open the link in the email we sent you.',
    );
  }
  return session;
}

export interface PlayerGuardOptions {
  authenticator: PlayerSessionAuthenticator;
  cookie: SessionCookie;
}

export function registerPlayerGuard(
  app: FastifyInstance,
  { authenticator, cookie }: PlayerGuardOptions,
): void {
  app.decorateRequest('playerSession', null);
  app.decorateRequest('playerSessionToken', null);

  app.addHook('onRoute', (route) => {
    if (isPlayerOnlyRoute(route.url) && route.config?.player !== 'required') {
      throw new Error(
        `Player route ${String(route.method)} ${route.url} must declare config.player: 'required'.`,
      );
    }
    if (isAdminRoute(route.url) && route.config?.player !== undefined) {
      throw new Error(
        `Admin route ${String(route.method)} ${route.url} cannot read a player session.`,
      );
    }
  });

  app.addHook('onRequest', async (request, reply) => {
    const access = request.routeOptions.config.player;
    if (access === undefined) {
      return;
    }
    // Personal answers are never cached by a browser or a proxy (kyp/backend/caching.md section 8).
    reply.header('cache-control', 'no-store');
    const token = readSessionToken(request, cookie);
    const session = token === null ? null : await authenticator.authenticate(token);
    request.playerSession = session;
    request.playerSessionToken = session === null ? null : token;
    if (access === 'required' && session === null) {
      throw new UnauthenticatedError('UNAUTHENTICATED', 'Please log in.');
    }
  });
}
