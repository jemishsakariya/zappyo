/**
 * The audit log viewer, `/v1/admin/audit-logs…` (kyp/backend/api-design.md, audit-logs; P7-BE-09). Both
 * routes need `audit-logs.view`. There is no route that changes or deletes an entry.
 */
import {
  AuditLogEntrySchema,
  AuditLogListItemSchema,
  AuditLogParamsSchema,
  dataOf,
  listOf,
  ListAuditLogsQuerySchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { AuditLogsService } from './audit-logs.service.js';

const TAGS = ['audit-logs'];
const PERMISSION = 'audit-logs.view';

export function registerAuditLogsAdminRoutes(
  app: ZappyoApp,
  { service }: { service: AuditLogsService },
): void {
  app.get('/v1/admin/audit-logs', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List audit log entries, newest first, by admin, action, entity and date',
      tags: TAGS,
      querystring: ListAuditLogsQuerySchema,
      response: { 200: listOf(AuditLogListItemSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.get('/v1/admin/audit-logs/:auditLogId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'One audit log entry with the values before and after',
      tags: TAGS,
      params: AuditLogParamsSchema,
      response: { 200: dataOf(AuditLogEntrySchema) },
    },
    handler: async (request) => ({ data: await service.get(request.params.auditLogId) }),
  });
}
