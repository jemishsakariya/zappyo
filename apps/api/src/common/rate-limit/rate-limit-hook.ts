/**
 * Applies rate limits to routes. Every `/v1/admin/` route counts against `global-admin` and every other
 * `/v1/` route against `global-public`. A route adds a stricter bucket with one line:
 * `config: { rateLimit: 'admin-login' }`. The website's server is not counted per IP (BE-0025): every page
 * render reaches the API from its one address, so it would use up the whole site's budget; the visitors'
 * own browser requests still count, and the reverse proxy limits what reaches the website.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { isWebsiteServer } from '../http/internal-caller.js';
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
  /** `X-Website-Secret`'s value; `null` exempts nobody. */
  websiteSecret: string | null;
}

/** Register after the cookie plugin, so `request.cookies` is filled. */
export function registerRateLimits(
  app: FastifyInstance,
  rateLimiter: RateLimiter,
  { adminCookieName, websiteSecret }: RateLimitHookOptions,
): void {
  app.addHook('onRequest', async (request) => {
    if (isWebsiteServer(request, websiteSecret)) {
      return;
    }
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
