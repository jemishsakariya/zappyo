/**
 * `POST /v1/security/csp-reports` (P8-FE-07, kyp/backend/api-design.md, security): where visitors'
 * browsers send the website's Content Security Policy violations. Always `204` once the body has one of
 * the two report shapes. Browsers send it by themselves, so it has no origin or CSRF check
 * (`browserReport`), its own rate limit and a small body limit. HTTP only; the rules are in the service.
 */
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  CSP_REPORT_BODY_LIMIT_BYTES,
  CSP_REPORT_CONTENT_TYPES,
  CSP_REPORTS_PATH,
  CspReportsBodySchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { CspReportsService } from './csp-reports.service.js';

export function registerCspReportRoutes(
  app: ZappyoApp,
  { service }: { service: CspReportsService },
): void {
  // Both report content types are JSON. Registered in this route's own scope, so no other route accepts
  // them.
  void app.register((plugin, _options, done) => {
    const scope = plugin.withTypeProvider<ZodTypeProvider>();
    scope.addContentTypeParser(
      [...CSP_REPORT_CONTENT_TYPES],
      { parseAs: 'string', bodyLimit: CSP_REPORT_BODY_LIMIT_BYTES },
      scope.getDefaultJsonParser('error', 'error'),
    );
    scope.post(CSP_REPORTS_PATH, {
      bodyLimit: CSP_REPORT_BODY_LIMIT_BYTES,
      config: { rateLimit: 'csp-report', browserReport: true },
      schema: {
        summary: 'Receive Content Security Policy violation reports from browsers (always 204)',
        tags: ['security'],
        body: CspReportsBodySchema,
      },
      handler: async (request, reply) => {
        const kept = service.record(request.body, request.log);
        request.log.debug({ kept }, 'csp reports received');
        return reply.code(204).header('cache-control', 'no-store').send();
      },
    });
    done();
  });
}
