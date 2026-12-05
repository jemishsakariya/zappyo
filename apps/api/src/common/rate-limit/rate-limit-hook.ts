/**
 * Applies rate limits to routes. Every `/v1/admin/` route counts against `global-admin` and every other
 * `/v1/` route against `global-public`. A route adds a stricter bucket with one line:
 * `config: { rateLimit: 'admin-login' }`.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { RateLimitBucket } from './buckets.js';
import type { RateLimiter } from './rate-limiter.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    /** A named bucket from kyp/backend/security.md section 2, applied on top of the global one. */
    rateLimit?: RateLimitBucket;
  }
}

function globalBucketOf(request: FastifyRequest): RateLimitBucket | null {
  const path = request.routeOptions.url ?? '';
  if (path.startsWith('/v1/admin/')) {
    return 'global-admin';
  }
  if (path.startsWith('/v1/')) {
    return 'global-public';
  }
  return null;
}

export interface RateLimitHookOptions {
  /** Name of the admin session cookie: `global-admin` counts per session when one is sent. */
  adminCookieName: string;
}

/** Register after the cookie plugin, so `request.cookies` is filled. */
export function registerRateLimits(
  app: FastifyInstance,
  rateLimiter: RateLimiter,
  { adminCookieName }: RateLimitHookOptions,
): void {
  app.addHook('onRequest', async (request) => {
    const ipSubject = `ip:${request.ip}`;
    const globalBucket = globalBucketOf(request);
    if (globalBucket !== null) {
      // The rate limiter hashes the subject, so the session token never reaches Redis.
      const sessionToken = request.cookies[adminCookieName];
      const subject =
        globalBucket === 'global-admin' && sessionToken !== undefined
          ? `session:${sessionToken}`
          : ipSubject;
      await rateLimiter.consume(globalBucket, subject);
    }
    const routeBucket = request.routeOptions.config.rateLimit;
    if (routeBucket !== undefined) {
      await rateLimiter.consume(routeBucket, ipSubject);
    }
  });
}
