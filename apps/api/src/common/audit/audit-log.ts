/**
 * Writing the audit log (kyp/backend/security.md section 8).
 *
 * `audit.record(entry, transaction)` inserts one row. Pass the transaction of the change, so the change and
 * its entry are saved or undone together. Without a transaction the row is written on its own: only for
 * events that change nothing else, such as a failed sign-in. There is no code that updates or deletes
 * audit rows. The list of actions, `AUDIT_ACTIONS`, is in `@zappyo/validation`, so the admin panel can
 * filter by action (decision 0030 section 7).
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { AuditAction } from '@zappyo/validation';

import type { IpHasher } from '../crypto/index.js';
import type { RequestContext } from '../http/request-context.js';
import { removeSecrets, type JsonObject } from './remove-secrets.js';

export interface AuditEntry {
  /** The admin who acted; `null` for the system or an unknown person. */
  adminUserId: string | null;
  action: AuditAction;
  entityType: string;
  entityId: string | null;
  /** One short sentence for the audit list. No secrets or personal data. */
  summary: string;
  /** Before/after values and other facts. Secret-named keys are replaced at any depth. */
  details?: Record<string, unknown>;
  /** Left out for work the system does on its own. */
  context?: RequestContext;
}

export interface AuditLog {
  record(entry: AuditEntry, transaction?: Transaction): Promise<void>;
}

const USER_AGENT_MAX_LENGTH = 512;

export interface AuditLogDependencies {
  database: DatabaseClient;
  hashIp: IpHasher;
}

export function createAuditLog({ database, hashIp }: AuditLogDependencies): AuditLog {
  return {
    async record(
      { adminUserId, action, entityType, entityId, summary, details, context },
      transaction,
    ) {
      await (transaction ?? database).auditLog.create({
        data: {
          adminUserId,
          action,
          entityType,
          entityId,
          summary,
          ...(details === undefined ? {} : { details: detailsJson(details) }),
          ipHash: context === undefined ? null : hashIp(context.ip),
          userAgent: context?.userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
          requestId: context?.requestId ?? null,
        },
      });
    },
  };
}

function detailsJson(details: Record<string, unknown>): JsonObject {
  const json = removeSecrets(details);
  return typeof json === 'object' && json !== null && !Array.isArray(json) ? json : {};
}
