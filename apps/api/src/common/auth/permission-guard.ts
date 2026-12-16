/**
 * The admin route guard (kyp/backend/auth-and-permissions.md section 10). Every `/v1/admin/` route declares
 * who may call it in `config.permission`:
 *
 * | Value | Who may call |
 * |---|---|
 * | `'public'` | Anyone (sign-in, forgot and reset password). Rate limits protect these. |
 * | `'any-session'` | Any signed-in admin, also one who still has to type the two-factor code (session read, logout, the code check). |
 * | `'authenticated'` | A full session: signed in, and past the code if two-factor is on (own sessions, password, two-factor settings). |
 * | a permission key | A full session that holds that permission. |
 *
 * The guard runs before the handler. It also puts the session on `request.adminSession` for handlers, and
 * marks every admin answer `Cache-Control: no-store`.
 *
 * Startup check: registering a `/v1/admin/` route without a valid `config.permission` throws, so the API
 * cannot start with an unguarded admin route. The guard must therefore be registered before any admin
 * route. `app.adminRoutes` lists every admin route with its access, for tests and documentation.
 */
import { PERMISSION_KEYS, type PermissionKey } from '@zappyo/validation';
import type { FastifyInstance } from 'fastify';

import { ForbiddenError, UnauthenticatedError } from '../errors/index.js';
import type { AdminSessionAuthenticator, AdminSessionContext } from './admin-session.js';
import { readSessionToken, type SessionCookie } from './session-cookie.js';

export type RouteAccess = PermissionKey | 'authenticated' | 'any-session' | 'public';

export interface AdminRouteInfo {
  method: string;
  url: string;
  access: RouteAccess;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Every `/v1/admin/` route registered so far, with who may call it. */
    adminRoutes: readonly AdminRouteInfo[];
  }
  interface FastifyContextConfig {
    /** Who may call this admin route. Required on every `/v1/admin/` route. */
    permission?: RouteAccess;
  }
  interface FastifyRequest {
    /** The checked admin session, or `null` when the request has none. Set on `/v1/admin/` routes only. */
    adminSession: AdminSessionContext | null;
    /** The raw session token from the cookie, when the session is valid. Needed to rotate or derive values. */
    adminSessionToken: string | null;
  }
}

const ACCESS_MARKERS: ReadonlySet<string> = new Set(['authenticated', 'any-session', 'public']);
const PERMISSIONS: ReadonlySet<string> = new Set(PERMISSION_KEYS);

export function isRouteAccess(value: unknown): value is RouteAccess {
  return typeof value === 'string' && (ACCESS_MARKERS.has(value) || PERMISSIONS.has(value));
}

export function isAdminRoute(path: string): boolean {
  return path === '/v1/admin' || path.startsWith('/v1/admin/');
}

/** The request's session, for handlers on routes that require one. */
export function requireAdminSession(request: {
  adminSession: AdminSessionContext | null;
}): AdminSessionContext {
  if (request.adminSession === null) {
    throw new UnauthenticatedError('UNAUTHENTICATED', 'Please sign in.');
  }
  return request.adminSession;
}

/**
 * The session, when it holds at least one of `permissions`: for a route open to more than one permission
 * (`config.permission: 'authenticated'`), such as an editor an SEO Manager may read (decision 0025 point 3).
 */
export function requireAnyPermission(
  request: { adminSession: AdminSessionContext | null },
  permissions: readonly PermissionKey[],
): AdminSessionContext {
  const session = requireAdminSession(request);
  if (!permissions.some((permission) => session.permissions.includes(permission))) {
    throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
  }
  return session;
}

export interface AdminGuardOptions {
  authenticator: AdminSessionAuthenticator;
  cookie: SessionCookie;
}

export function registerAdminGuard(
  app: FastifyInstance,
  { authenticator, cookie }: AdminGuardOptions,
): void {
  app.decorateRequest('adminSession', null);
  app.decorateRequest('adminSessionToken', null);

  const adminRoutes: AdminRouteInfo[] = [];
  app.decorate('adminRoutes', adminRoutes);
  app.addHook('onRoute', (route) => {
    if (!isAdminRoute(route.url)) {
      return;
    }
    const access = route.config?.permission;
    if (!isRouteAccess(access)) {
      throw new Error(
        `Admin route ${String(route.method)} ${route.url} must declare config.permission ` +
          `(a permission key, 'authenticated', 'any-session' or 'public').`,
      );
    }
    for (const method of [route.method].flat()) {
      adminRoutes.push({ method, url: route.url, access });
    }
  });

  app.addHook('onRequest', async (request, reply) => {
    const path = request.routeOptions.url;
    if (path === undefined || !isAdminRoute(path)) {
      return;
    }
    // Admin answers are never cached by a browser or a proxy (kyp/backend/caching.md rule 5).
    reply.header('cache-control', 'no-store');
    const access = request.routeOptions.config.permission;
    if (!isRouteAccess(access)) {
      // The startup check above stops this from happening; refuse rather than allow.
      throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
    }

    const token = readSessionToken(request, cookie);
    const session = token === null ? null : await authenticator.authenticate(token);
    request.adminSession = session;
    request.adminSessionToken = session === null ? null : token;

    if (access === 'public') {
      return;
    }
    if (session === null) {
      throw new UnauthenticatedError('UNAUTHENTICATED', 'Please sign in.');
    }
    if (access === 'any-session') {
      return;
    }
    if (session.state !== 'ACTIVE') {
      throw new UnauthenticatedError(
        'TOTP_REQUIRED',
        'Please finish signing in with your two-factor code.',
      );
    }
    if (access !== 'authenticated' && !session.permissions.includes(access)) {
      throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
    }
  });
}
