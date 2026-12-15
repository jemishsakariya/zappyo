/**
 * `/internal/*` routes answer only our own services: the proxy's checks (BE-0007) and the worker's
 * scheduled runs. They send `API_INTERNAL_SECRET` in `X-Internal-Secret`, compared in constant time.
 */
import type { FastifyRequest } from 'fastify';

import { safeEqual } from '../crypto/index.js';

export const INTERNAL_SECRET_HEADER = 'x-internal-secret';

/** The header the website's server sends with its own requests (BE-0025). */
export const WEBSITE_SECRET_HEADER = 'x-website-secret';

/**
 * True for a request from the website's server: its page renders and cached reads. Never true without a
 * configured secret, and never for the reverse proxy's or a browser's requests, which do not know it.
 */
export function isWebsiteServer(request: FastifyRequest, websiteSecret: string | null): boolean {
  const secret = request.headers[WEBSITE_SECRET_HEADER];
  return websiteSecret !== null && typeof secret === 'string' && safeEqual(secret, websiteSecret);
}

export function isInternalCaller(request: FastifyRequest, internalSecret: string): boolean {
  const secret = request.headers[INTERNAL_SECRET_HEADER];
  return typeof secret === 'string' && safeEqual(secret, internalSecret);
}
