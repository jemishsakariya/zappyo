import { LivenessSchema, type Liveness } from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';

/**
 * Health checks for Docker and the proxy. Reachable only on the private network: the proxy does not
 * forward /health from the internet (kyp/backend/security.md section 7).
 */
export function registerHealthRoutes(app: ZappyoApp): void {
  app.get('/health/live', {
    schema: {
      summary: 'The process is running',
      tags: ['health'],
      response: { 200: LivenessSchema },
    },
    handler: (): Liveness => ({ status: 'ok' }),
  });
}
