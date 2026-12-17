/**
 * How long a request may take to arrive and how large its body may be (P8-BE-07, kyp/backend/security.md
 * section 15). Every number is set here on purpose rather than left to Fastify's defaults, and each route
 * group gets the body limit its largest valid request needs.
 */
import type { FastifyInstance, FastifyServerOptions } from 'fastify';

const KIB = 1024;
const MIB = 1024 * KIB;

/** Public and internal routes: the largest form or batch is far below this. */
export const DEFAULT_BODY_LIMIT_BYTES = 1 * MIB;

/**
 * Admin routes: a blog post may hold 200,000 characters of HTML and 400,000 of editor JSON, and a character
 * can take three bytes (Hindi text), which is about 1.8 MB.
 */
export const ADMIN_BODY_LIMIT_BYTES = 4 * MIB;

/**
 * Opening a folder upload sends its manifest, one `{ relativePath, sizeBytes }` entry per file. 16 MiB holds
 * the default largest folder (20,000 files) with paths of up to 800 bytes, or the hardest cap (100,000 files)
 * with paths of about 130 bytes. A larger manifest is refused with `PAYLOAD_TOO_LARGE`; such a folder can
 * still be uploaded as a ZIP.
 */
export const UPLOAD_MANIFEST_BODY_LIMIT_BYTES = 16 * MIB;
const UPLOAD_SESSION_ROUTE = '/v1/admin/upload-sessions';

/**
 * Server timeouts, given to `Fastify()`.
 * - `requestTimeout`: the whole request (headers and body) must arrive within 30 seconds, so a client that
 *   sends slowly cannot hold a connection open (bodies are at most 16 MiB, from our own proxy).
 * - `connectionTimeout`: a socket with no traffic for 2 minutes is closed.
 * - `keepAliveTimeout`: an idle keep-alive connection is kept 72 seconds, longer than the usual 60-second
 *   upstream keep-alive of a proxy, so a proxy that reuses connections never sends on one the API is closing.
 * Handlers have no timeout of their own: every query (statement timeout), Redis command and outbound call
 * they make has one (kyp/backend/security.md section 15).
 */
export const SERVER_TIMEOUTS = {
  requestTimeout: 30_000,
  connectionTimeout: 120_000,
  keepAliveTimeout: 72_000,
} as const satisfies Pick<
  FastifyServerOptions,
  'requestTimeout' | 'connectionTimeout' | 'keepAliveTimeout'
>;

/** The body limit of one route, by its group. */
export function bodyLimitFor(method: string, url: string): number {
  if (method === 'POST' && url === UPLOAD_SESSION_ROUTE) {
    return UPLOAD_MANIFEST_BODY_LIMIT_BYTES;
  }
  if (url.startsWith('/v1/admin/')) {
    return ADMIN_BODY_LIMIT_BYTES;
  }
  return DEFAULT_BODY_LIMIT_BYTES;
}

/**
 * Gives every route its group's body limit, unless the route sets its own (the analytics events route
 * sets a smaller one). Register before any route.
 */
export function registerBodyLimits(app: FastifyInstance): void {
  app.addHook('onRoute', (route) => {
    if (route.bodyLimit !== undefined) {
      return;
    }
    const methods = [route.method].flat();
    route.bodyLimit = Math.max(...methods.map((method) => bodyLimitFor(method, route.url)));
  });
}
