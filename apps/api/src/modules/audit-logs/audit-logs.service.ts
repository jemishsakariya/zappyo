/**
 * Reading the audit log (P7-BE-09; kyp/backend/api-design.md, audit-logs). Read-only: the log is
 * append-only, and `audit_logs` refuses updates with the `forbid_update()` trigger (decision 0030
 * section 7). An entry never shows the IP hash; secret values were removed when it was written.
 */
import type { AuditLogEntry, AuditLogListItem, ListAuditLogsQuery } from '@zappyo/validation';
import { z } from 'zod';

import { NotFoundError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type {
  AuditLogEntryRow,
  AuditLogListRow,
  AuditLogsRepository,
} from './audit-logs.repository.js';

export interface AuditLogsService {
  list(query: ListAuditLogsQuery): Promise<Page<AuditLogListItem>>;
  get(auditLogId: string): Promise<AuditLogEntry>;
}

const DetailsSchema = z.record(z.string(), z.json());

function toListItem(row: AuditLogListRow): AuditLogListItem {
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    admin: row.adminUser,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    summary: row.summary,
  };
}

/** `details.before` and `details.after` on their own; the other stored facts stay in `details`. */
function toEntry(row: AuditLogEntryRow): AuditLogEntry {
  const parsed = DetailsSchema.safeParse(row.details);
  const { before = null, after = null, ...rest } = parsed.success ? parsed.data : {};
  return {
    ...toListItem(row),
    before,
    after,
    details: Object.keys(rest).length === 0 ? null : rest,
    userAgent: row.userAgent,
    requestId: row.requestId,
  };
}

export function createAuditLogsService({
  repository,
}: {
  repository: AuditLogsRepository;
}): AuditLogsService {
  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          {
            adminUserId: query.adminUserId,
            action: query.action,
            entityType: query.entityType,
            entityId: query.entityId,
            from: query.from,
            to: query.to,
          },
          window,
        );
        return { items: items.map(toListItem), total };
      });
    },

    async get(auditLogId) {
      const row = await repository.findById(auditLogId);
      if (row === null) {
        throw new NotFoundError('NOT_FOUND', 'This audit log entry does not exist.');
      }
      return toEntry(row);
    },
  };
}
