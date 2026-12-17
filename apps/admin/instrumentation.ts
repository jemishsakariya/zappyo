/**
 * Runs once when the admin panel's server starts. Reading the configuration here makes a missing or
 * malformed environment variable stop the server at start, with the variable's name, instead of on the
 * first page.
 *
 * It also starts the server's error tracking (P8-PL-08, decision 0031 section 5): errors only, scrubbed by
 * the same `@zappyo/monitoring` as every app, and nothing at all without `SENTRY_DSN`. Next.js calls
 * `onRequestError` for every error a server render, route handler or server action throws.
 */
import type { Instrumentation } from 'next';

import { activeMonitor } from '@zappyo/monitoring';

export async function register(): Promise<void> {
  // eslint-disable-next-line no-restricted-properties -- Next.js's runtime flag, not configuration.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getEnv } = await import('./lib/env');
    const env = getEnv();
    // Loaded here only, so the edge runtime (the proxy) never bundles the Node.js SDK.
    const { createNodeMonitor } = await import('@zappyo/monitoring/node');
    const { setActiveMonitor } = await import('@zappyo/monitoring');
    setActiveMonitor(createNodeMonitor({ ...env.monitoring, service: 'admin' }));
  }
}

/** The digest Next.js shows in place of a server error's message. */
function digestOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('digest' in error)) {
    return null;
  }
  return typeof error.digest === 'string' ? error.digest : null;
}

/**
 * Reports a server error with the route's pattern (`/games/[gameId]`), never the address with its query
 * string. The disabled monitor (no DSN, or the edge runtime) does nothing.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const digest = digestOf(error);
  activeMonitor().captureError(error, {
    tags: {
      method: request.method,
      route: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource ?? 'none',
      ...(digest === null ? {} : { digest }),
    },
  });
};
