/**
 * CSRF protection (kyp/backend/auth-and-permissions.md section 5). It applies to every `POST`, `PATCH`,
 * `PUT` and `DELETE` under `/v1/`, so a route cannot forget it:
 *
 * 1. The `Origin` header must be exactly our site's origin: the admin origin for `/v1/admin/…`, the website
 *    origin for every other route. A missing origin, another site or a game host is refused.
 * 2. When the request has a session, the `X-CSRF-Token` header must match the session's token: the admin
 *    session on admin routes, the player session on the routes that read it (`config.player`). Public routes
 *    (login, register, forgot and reset password) have no session to protect and rely on the origin check.
 *
 * Runs after the admin and player guards, which put the sessions on the request. Failures are
 * `403 CSRF_FAILED`.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { safeEqual } from '../crypto/index.js';
import { ForbiddenError } from '../errors/index.js';
import { hashCsrfToken } from './csrf-token.js';
import { isAdminRoute } from './permission-guard.js';

const STATE_CHANGING_METHODS: ReadonlySet<string> = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export interface CsrfOptions {
  webOrigin: string;
  adminOrigin: string;
}

function refuse(): never {
  throw new ForbiddenError(
    'CSRF_FAILED',
    'This request was refused for your safety. Reload the page and try again.',
  );
}

export function registerCsrfProtection(
  app: FastifyInstance,
  { webOrigin, adminOrigin }: CsrfOptions,
): void {
  app.addHook('onRequest', (request, _reply, done) => {
    try {
      checkCsrf(request);
      done();
    } catch (error) {
      done(error instanceof Error ? error : new Error(String(error)));
    }
  });

  function checkCsrf(request: FastifyRequest): void {
    const path = request.routeOptions.url;
    if (
      !STATE_CHANGING_METHODS.has(request.method) ||
      path === undefined ||
      !path.startsWith('/v1/')
    ) {
      return;
    }
    const isAdmin = isAdminRoute(path);
    if (request.headers.origin !== (isAdmin ? adminOrigin : webOrigin)) {
      refuse();
    }
    const session = isAdmin ? request.adminSession : request.playerSession;
    if (session === null || request.routeOptions.config.permission === 'public') {
      return;
    }
    const header = request.headers['x-csrf-token'];
    if (typeof header !== 'string' || !safeEqual(hashCsrfToken(header), session.csrfTokenHash)) {
      refuse();
    }
  }
}
