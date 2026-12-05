/**
 * Headers every API response carries (kyp/backend/security.md section 6). API responses are JSON, never
 * pages, so the content security policy allows nothing. `same-origin` (never `same-site`) stops a game
 * host, which is the same site, from loading our responses (decision 0016).
 */
import type { FastifyInstance } from 'fastify';

import { REQUEST_ID_HEADER } from './request-id.js';

export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'cross-origin-resource-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
} as const;

/** Swagger UI is an HTML page with scripts; it gets every header except the strict policy. */
const DOCS_PREFIX = '/docs';

export function registerResponseHeaders(app: FastifyInstance): void {
  app.addHook('onSend', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      const isDocsPage = request.url.startsWith(DOCS_PREFIX);
      if (!(isDocsPage && name === 'content-security-policy')) {
        reply.header(name, value);
      }
    }
  });
}
