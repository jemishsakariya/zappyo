/**
 * `POST /v1/analytics/events` (P7-BE-02, kyp/backend/api-design.md, analytics): the website's batches of
 * analytics events. Always `202` with no body once the envelope is valid, whatever happened to each event;
 * closed in maintenance mode like every public route. HTTP only; the rules are in the service.
 */
import { AnalyticsEventBatchBodySchema } from '@zappyo/validation';
import type { FastifyRequest } from 'fastify';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { countryHeaderOf } from '../../common/http/request-context.js';
import type { AnalyticsEventsService, AnalyticsRequestFacts } from './events.service.js';

/** 20 events are a few kilobytes; anything larger is not a batch from our website. */
const EVENT_BATCH_BODY_LIMIT_BYTES = 64 * 1024;

/** The request facts the analytics rules read. */
export function analyticsFactsOf(request: FastifyRequest): AnalyticsRequestFacts {
  const clientHintBrands = request.headers['sec-ch-ua'];
  return {
    userAgent: request.headers['user-agent'],
    clientHintBrands: typeof clientHintBrands === 'string' ? clientHintBrands : undefined,
    countryHeader: countryHeaderOf(request),
    optedOut: request.headers.dnt === '1' || request.headers['sec-gpc'] === '1',
  };
}

export function registerAnalyticsEventRoutes(
  app: ZappyoApp,
  { service }: { service: AnalyticsEventsService },
): void {
  app.post('/v1/analytics/events', {
    bodyLimit: EVENT_BATCH_BODY_LIMIT_BYTES,
    config: { rateLimit: 'analytics-ingest' },
    schema: {
      summary: 'Record a batch of analytics events (each event is checked alone; always 202)',
      tags: ['analytics'],
      body: AnalyticsEventBatchBodySchema,
    },
    handler: async (request, reply) => {
      const result = await service.ingest(request.body, analyticsFactsOf(request));
      request.log.debug(result, 'analytics batch');
      return reply.code(202).header('cache-control', 'no-store').send();
    },
  });
}
