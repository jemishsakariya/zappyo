/**
 * The audit-logs module: the read-only audit log viewer (kyp/backend/api-design.md, audit-logs; P7-BE-09).
 * Entries are written by `common/audit`, never here.
 */
import type { DatabaseClient } from '@zappyo/database';
import { ListAuditLogsQuerySchema, type AuditLogListItem } from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerAuditLogsAdminRoutes } from './audit-logs.admin-routes.js';
import { createAuditLogsRepository } from './audit-logs.repository.js';
import { createAuditLogsService } from './audit-logs.service.js';

/** What other modules use: the newest entries, as the first page of the audit log lists them. */
export interface AuditLogsModule {
  newest(limit: number): Promise<AuditLogListItem[]>;
}

export function auditLogsModule(
  app: ZappyoApp,
  { database }: { database: DatabaseClient },
): AuditLogsModule {
  const service = createAuditLogsService({ repository: createAuditLogsRepository(database) });
  registerAuditLogsAdminRoutes(app, { service });
  return {
    async newest(limit) {
      const page = await service.list(ListAuditLogsQuerySchema.parse({ pageSize: limit }));
      return page.data;
    },
  };
}
