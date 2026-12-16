/**
 * The worker's submission routes (decision BE-0010; not public API, hidden from the OpenAPI document):
 *
 * - `POST /internal/submissions/{submissionId}/scan-finished`, after each `scan-submission-file`: moves a
 *   submission whose files are all scanned on, and emails staff.
 * - `POST /internal/submissions/requeue-stuck-scans`, every 5 minutes (`requeue-stuck-submission-scans`).
 *
 * Only a caller that sends `API_INTERNAL_SECRET` in `X-Internal-Secret` gets an answer other than `403`.
 */
import {
  INTERNAL_REQUEUE_STUCK_SUBMISSION_SCANS_PATH,
  SubmissionParamsSchema,
} from '@zappyo/validation';
import type { FastifyRequest } from 'fastify';

import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { isInternalCaller } from '../../common/http/internal-caller.js';
import type { SubmissionScansService } from './submission-scans.service.js';

export function registerSubmissionInternalRoutes(
  app: ZappyoApp,
  { service, internalSecret }: { service: SubmissionScansService; internalSecret: string },
): void {
  function requireInternal(request: FastifyRequest): void {
    if (!isInternalCaller(request, internalSecret)) {
      throw new ForbiddenError('FORBIDDEN', 'This route is for Zappyo services only.');
    }
  }

  app.post('/internal/submissions/:submissionId/scan-finished', {
    schema: { hide: true, params: SubmissionParamsSchema },
    handler: async (request, reply) => {
      requireInternal(request);
      const result = await service.scanFinished(request.params.submissionId, request.id);
      return reply.header('cache-control', 'no-store').send({ data: result });
    },
  });

  app.post(INTERNAL_REQUEUE_STUCK_SUBMISSION_SCANS_PATH, {
    schema: { hide: true },
    handler: async (request, reply) => {
      requireInternal(request);
      const result = await service.requeueStuck(request.id);
      return reply.header('cache-control', 'no-store').send({ data: result });
    },
  });
}
