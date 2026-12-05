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

export function registerRateLimits(app: FastifyInstance, rateLimiter: RateLimiter): void {
  app.addHook('onRequest', async (request) => {
    // Keyed by IP until sessions exist; global-admin moves to the session in P1-BE-12.
    const subject = `ip:${request.ip}`;
    const globalBucket = globalBucketOf(request);
    if (globalBucket !== null) {
      await rateLimiter.consume(globalBucket, subject);
    }
    const routeBucket = request.routeOptions.config.rateLimit;
    if (routeBucket !== undefined) {
      await rateLimiter.consume(routeBucket, subject);
    }
  });
}
