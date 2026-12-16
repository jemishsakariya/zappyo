/**
 * Developers: the people and studios behind submissions (kyp/backend/api-design.md, developers; P6-BE-12).
 *
 * Rules:
 * - A developer is created by their first submission (P6-BE-03), never here. Staff read the list and one
 *   developer's whole history (their submissions and the games made from them), and edit the details and
 *   the internal notes with the `updatedAt` they loaded (`409 STALE_UPDATE`).
 * - The email is the developer's identity and is not edited.
 * - There is no delete (decision 0028 section 9): a developer with games cannot even be removed in the
 *   database (`games.developer_id` is `RESTRICT`).
 * - An edit is audit-logged with the names of the fields that changed, never their text (the notes and
 *   the names are personal data).
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  DEVELOPER_SORT_FIELDS,
  parseSort,
  type AdminDeveloper,
  type AdminDeveloperListItem,
  type ListDevelopersQuery,
  type UpdateDeveloperBody,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { ConflictError, NotFoundError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { toAdminDeveloper, toAdminDeveloperListItem } from './developers.mapper.js';
import type { Database, DeveloperRow, DevelopersRepository } from './developers.repository.js';

export interface DevelopersService {
  list(query: ListDevelopersQuery): Promise<Page<AdminDeveloperListItem>>;
  get(developerId: string): Promise<AdminDeveloper>;
  update(
    actor: AdminSessionContext,
    developerId: string,
    body: UpdateDeveloperBody,
    context: RequestContext,
  ): Promise<AdminDeveloper>;
}

export interface DevelopersServiceDependencies {
  database: DatabaseClient;
  repository: DevelopersRepository;
  audit: AuditLog;
  clock: Clock;
}

const NOT_FOUND_MESSAGE = 'This developer does not exist.';
const STALE_MESSAGE = 'Someone else changed this developer. Reload and try again.';

const EDITABLE_FIELDS = ['name', 'contactName', 'website', 'internalNotes'] as const;

export function createDevelopersService({
  database,
  repository,
  audit,
  clock,
}: DevelopersServiceDependencies): DevelopersService {
  async function load(client: Database, developerId: string): Promise<DeveloperRow> {
    const row = await repository.findById(client, developerId);
    if (row === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return row;
  }

  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          {
            q: query.q,
            verified: query.verified === undefined ? undefined : query.verified === 'true',
            sort: parseSort(query.sort, DEVELOPER_SORT_FIELDS),
          },
          window,
        );
        return { items: items.map(toAdminDeveloperListItem), total };
      });
    },

    async get(developerId) {
      return toAdminDeveloper(await load(database, developerId));
    },

    async update(actor, developerId, { updatedAt, ...change }, context) {
      const after = await runInTransaction(database, async (transaction) => {
        const before = await load(transaction, developerId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const changedFields = EDITABLE_FIELDS.filter(
          (field) => change[field] !== undefined && change[field] !== before[field],
        );
        if (changedFields.length === 0) {
          return before;
        }
        const saved = await repository.update(
          transaction,
          developerId,
          change,
          before.updatedAt,
          clock.now(),
        );
        if (!saved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'developers.updated',
            entityType: 'developer',
            entityId: developerId,
            summary: 'Changed a developer',
            details: { changedFields },
            context,
          },
          transaction,
        );
        return load(transaction, developerId);
      });
      return toAdminDeveloper(after);
    },
  };
}
