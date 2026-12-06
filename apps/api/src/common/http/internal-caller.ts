/**
 * `/internal/*` routes answer only our own services: the proxy's checks (BE-0007) and the worker's
 * scheduled runs. They send `API_INTERNAL_SECRET` in `X-Internal-Secret`, compared in constant time.
 */
import type { FastifyRequest } from 'fastify';

import { safeEqual } from '../crypto/index.js';

export const INTERNAL_SECRET_HEADER = 'x-internal-secret';

export function isInternalCaller(request: FastifyRequest, internalSecret: string): boolean {
  const secret = request.headers[INTERNAL_SECRET_HEADER];
  return typeof secret === 'string' && safeEqual(secret, internalSecret);
}
