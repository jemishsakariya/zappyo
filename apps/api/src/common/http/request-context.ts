/**
 * The facts about a request that services record (audit log, sessions) without knowing about HTTP.
 * Routes build it with `requestContextOf(request)` and pass it down.
 */
import type { FastifyRequest } from 'fastify';

export interface RequestContext {
  /** The client's address (`request.ip`, which trusts X-Forwarded-For only from our own proxies). */
  ip: string;
  userAgent: string | undefined;
  requestId: string;
}

export function requestContextOf(request: FastifyRequest): RequestContext {
  return { ip: request.ip, userAgent: request.headers['user-agent'], requestId: request.id };
}
