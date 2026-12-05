/**
 * Roles: bundles of permissions (kyp/backend/auth-and-permissions.md section 10).
 *
 * Rules:
 * - Built-in roles cannot be deleted; the Super Admin role cannot be changed at all (it always holds every
 *   permission). A role that admins hold cannot be deleted (`ROLE_IN_USE`).
 * - An admin can put into a role, or take out of it, only permissions they hold themselves.
 * - After a permission change, every holder's open sessions reload their permissions on the next request.
 */
import { isUniqueConstraintError, runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  PERMISSIONS,
  SUPER_ADMIN_ROLE_KEY,
  type CreateRoleBody,
  type PaginationQuery,
  type PermissionInfo,
  type Role,
  type UpdateRoleBody,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import type { AdminSessionService } from '../admin-auth/index.js';
import { permissionKeysOf, toRole } from './admin-users.mapper.js';
import type { Database } from './admin-users.repository.js';
import { listChanges, permissionsMissing, roleKeyFrom } from './admin-users.rules.js';
import type { RoleRow, RolesRepository } from './roles.repository.js';

export interface RolesService {
  list(query: PaginationQuery): Promise<Page<Role>>;
  permissions(): PermissionInfo[];
  create(actor: AdminSessionContext, body: CreateRoleBody, context: RequestContext): Promise<Role>;
  update(
    actor: AdminSessionContext,
    roleId: string,
    body: UpdateRoleBody,
    context: RequestContext,
  ): Promise<Role>;
  delete(actor: AdminSessionContext, roleId: string, context: RequestContext): Promise<void>;
}

export interface RolesServiceDependencies {
  database: DatabaseClient;
  repository: RolesRepository;
  sessions: AdminSessionService;
  audit: AuditLog;
  clock: Clock;
}

function auditSnapshot(role: RoleRow): Record<string, unknown> {
  return {
    name: role.name,
    description: role.description,
    permissions: permissionKeysOf(role),
  };
}

function requireHeld(actor: AdminSessionContext, permissions: Iterable<string>): void {
  const missing = permissionsMissing(actor.permissions, permissions);
  if (missing.length > 0) {
    throw new ForbiddenError(
      'FORBIDDEN',
      'You can only give or take away permissions you hold yourself.',
      { missingPermissions: missing },
    );
  }
}

export function createRolesService({
  database,
  repository,
  sessions,
  audit,
  clock,
}: RolesServiceDependencies): RolesService {
  async function loadRole(client: Database, roleId: string): Promise<RoleRow> {
    const role = await repository.findById(client, roleId);
    if (role === null) {
      throw new NotFoundError('NOT_FOUND', 'This role does not exist.');
    }
    return role;
  }

  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(window);
        return { items: items.map(toRole), total };
      });
    },

    permissions() {
      return PERMISSIONS.map(({ key, group, description }) => ({ key, group, description }));
    },

    async create(actor, { name, description, permissions }, context) {
      requireHeld(actor, permissions);
      const key = roleKeyFrom(name);
      if (key.length === 0) {
        throw new ValidationError('VALIDATION_ERROR', 'Use letters or digits in the role name.');
      }
      const created = await runInTransaction(database, async (transaction) => {
        let role: RoleRow;
        try {
          role = await repository.create(transaction, {
            key,
            name,
            description,
            permissionKeys: permissions,
          });
        } catch (error) {
          if (isUniqueConstraintError(error)) {
            throw new ConflictError('ALREADY_EXISTS', 'A role with this name already exists.');
          }
          throw error;
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'roles.created',
            entityType: 'role',
            entityId: role.id,
            summary: `Created the role ${name}`,
            details: { after: auditSnapshot(role) },
            context,
          },
          transaction,
        );
        return role;
      });
      return toRole(created);
    },

    async update(actor, roleId, { name, description, permissions, updatedAt }, context) {
      const { after, holderIds, permissionsChanged } = await runInTransaction(
        database,
        async (transaction) => {
          const before = await loadRole(transaction, roleId);
          if (before.key === SUPER_ADMIN_ROLE_KEY) {
            throw new BusinessRuleError(
              'SYSTEM_ROLE',
              'The Super Admin role always has every permission and cannot be changed.',
            );
          }
          if (updatedAt !== before.updatedAt.toISOString()) {
            throw new ConflictError(
              'STALE_UPDATE',
              'Someone else changed this role. Reload and try again.',
            );
          }
          const changes =
            permissions === undefined
              ? { added: [], removed: [] }
              : listChanges(permissionKeysOf(before), permissions);
          requireHeld(actor, [...changes.added, ...changes.removed]);

          const isSaved = await repository.update(
            transaction,
            roleId,
            { name, description },
            before.updatedAt,
            clock.now(),
          );
          if (!isSaved) {
            throw new ConflictError(
              'STALE_UPDATE',
              'Someone else changed this role. Reload and try again.',
            );
          }
          const hasPermissionChange = changes.added.length > 0 || changes.removed.length > 0;
          if (permissions !== undefined && hasPermissionChange) {
            await repository.setPermissions(transaction, roleId, permissions);
          }
          const saved = await loadRole(transaction, roleId);
          await audit.record(
            {
              adminUserId: actor.adminUserId,
              action: 'roles.updated',
              entityType: 'role',
              entityId: roleId,
              summary: `Changed the role ${saved.name}`,
              details: { before: auditSnapshot(before), after: auditSnapshot(saved) },
              context,
            },
            transaction,
          );
          return {
            after: saved,
            holderIds: await repository.holderIds(transaction, roleId),
            permissionsChanged: hasPermissionChange,
          };
        },
      );

      if (permissionsChanged) {
        await sessions.refreshAllOf(holderIds);
      }
      return toRole(after);
    },

    async delete(actor, roleId, context) {
      await runInTransaction(database, async (transaction) => {
        const role = await loadRole(transaction, roleId);
        if (role.isSystem) {
          throw new BusinessRuleError('SYSTEM_ROLE', 'Built-in roles cannot be deleted.');
        }
        if (role._count.adminUsers > 0) {
          throw new ConflictError(
            'ROLE_IN_USE',
            'Admins still hold this role. Take it away from them first.',
          );
        }
        await repository.delete(transaction, roleId);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'roles.deleted',
            entityType: 'role',
            entityId: roleId,
            summary: `Deleted the role ${role.name}`,
            details: { before: auditSnapshot(role) },
            context,
          },
          transaction,
        );
      });
    },
  };
}
