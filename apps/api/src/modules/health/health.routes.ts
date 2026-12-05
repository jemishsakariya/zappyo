import {
  LivenessSchema,
  ReadinessSchema,
  type Liveness,
  type ReadinessBody,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { checkReadiness, type ReadinessCheck } from './readiness.js';

/**
 * Health checks for Docker and the proxy. Reachable only on the private network: the proxy does not
 * forward /health from the internet (kyp/backend/security.md section 7).
 */
export function registerHealthRoutes(app: ZappyoApp, checks: readonly ReadinessCheck[]): void {
  app.get('/health/live', {
    schema: {
      summary: 'The process is running',
      tags: ['health'],
      response: { 200: LivenessSchema },
    },
    handler: (): Liveness => ({ status: 'ok' }),
  });

  app.get('/health/ready', {
    schema: {
      summary: 'Every dependency (database, Redis, storage) answers',
      tags: ['health'],
      response: { 200: ReadinessSchema, 503: ReadinessSchema },
    },
    handler: async (_request, reply): Promise<ReadinessBody> => {
      const readiness = await checkReadiness(checks);
      reply.code(readiness.isReady ? 200 : 503).header('cache-control', 'no-store');
      return {
        status: readiness.isReady ? 'ok' : 'unavailable',
        dependencies: readiness.dependencies,
      };
    },
  });
}
