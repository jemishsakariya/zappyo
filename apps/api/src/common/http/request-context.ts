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
  /**
   * The CDN's country header as sent (`cf-ipcountry`), for analytics events the API records itself
   * (P7-BE-02). Only the two-letter country is ever kept; left out when no CDN sent one.
   */
  country?: string;
}

/** The headers a CDN puts the visitor's country in: Cloudflare's, then CloudFront's. */
export const COUNTRY_HEADERS = ['cf-ipcountry', 'cloudfront-viewer-country'] as const;

/** The first country header the request carries. */
export function countryHeaderOf(request: FastifyRequest): string | undefined {
  for (const name of COUNTRY_HEADERS) {
    const value = request.headers[name];
    if (typeof value === 'string' && value !== '') {
      return value;
    }
  }
  return undefined;
}

export function requestContextOf(request: FastifyRequest): RequestContext {
  const context = {
    ip: request.ip,
    userAgent: request.headers['user-agent'],
    requestId: request.id,
  };
  const country = countryHeaderOf(request);
  return country === undefined ? context : { ...context, country };
}
