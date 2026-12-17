/**
 * The audit-logs module: the read-only audit log viewer (kyp/backend/api-design.md, audit-logs; P7-BE-09).
 * Entries are written by `common/audit`, never here.
 */
import type { DatabaseClient } from '@zappyo/database';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerAuditLogsAdminRoutes } from './audit-logs.admin-routes.js';
import { createAuditLogsRepository } from './audit-logs.repository.js';
import { createAuditLogsService } from './audit-logs.service.js';

export function auditLogsModule(app: ZappyoApp, { database }: { database: DatabaseClient }): void {
  const service = createAuditLogsService({ repository: createAuditLogsRepository(database) });
  registerAuditLogsAdminRoutes(app, { service });
}
