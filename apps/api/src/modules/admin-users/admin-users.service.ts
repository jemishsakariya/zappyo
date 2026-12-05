/**
 * Admin accounts: list, invite, change name, roles and status, reset two-factor
 * (kyp/backend/auth-and-permissions.md sections 9 and 10).
 *
 * Rules:
 * - An admin can manage only accounts whose permissions they hold, and give or take away only roles whose
 *   permissions they hold (`permissionsMissing`). Super Admins hold everything.
 * - Nobody can disable their own account or reset their own two-factor.
 * - At least one Super Admin who can sign in always remains (`LAST_SUPER_ADMIN`).
 * - A role or status change, and a two-factor reset, end every session of that admin after the change is
 *   saved, so the next request uses the new rights.
 * - Every change is audit-logged in its own transaction.
 */
import {
  isUniqueConstraintError,
  runInTransaction,
  type DatabaseClient,
  type Transaction,
} from '@zappyo/database';
import {
  SUPER_ADMIN_ROLE_KEY,
  type AdminUser,
  type CreateAdminUserBody,
  type ListAdminUsersQuery,
} from '@zappyo/validation';

import type { AuditAction, AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { generateToken, sha256Hex } from '../../common/crypto/index.js';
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
import { permissionKeysOf, toAdminUser } from './admin-users.mapper.js';
import type { AdminUserRow, AdminUsersRepository, Database } from './admin-users.repository.js';
import { listChanges, permissionsMissing } from './admin-users.rules.js';
import type { InviteSender } from './invite-sender.js';
import type { RoleRow, RolesRepository } from './roles.repository.js';

const INVITE_LIFETIME_MS = 72 * 60 * 60 * 1000;

export interface AdminUserChange {
  displayName?: string | undefined;
  roleIds?: readonly string[] | undefined;
  isActive?: boolean | undefined;
  /** The `updatedAt` the form loaded; left out by the one-click actions (disable, enable). */
  updatedAt?: string | undefined;
}

export interface AdminUsersService {
  list(query: ListAdminUsersQuery): Promise<Page<AdminUser>>;
  get(adminUserId: string): Promise<AdminUser>;
  invite(
    actor: AdminSessionContext,
    body: CreateAdminUserBody,
    context: RequestContext,
  ): Promise<AdminUser>;
  update(
    actor: AdminSessionContext,
    adminUserId: string,
    change: AdminUserChange,
    context: RequestContext,
  ): Promise<AdminUser>;
  resetTwoFactor(
    actor: AdminSessionContext,
    adminUserId: string,
    context: RequestContext,
  ): Promise<AdminUser>;
}

export interface AdminUsersServiceDependencies {
  database: DatabaseClient;
  repository: AdminUsersRepository;
  roles: RolesRepository;
  sessions: AdminSessionService;
  audit: AuditLog;
  inviteSender: InviteSender;
  adminOrigin: string;
  clock: Clock;
}

const NOT_FOUND_MESSAGE = 'This admin does not exist.';
const STALE_MESSAGE = 'Someone else changed this admin. Reload and try again.';

function isSuperAdmin(admin: AdminUserRow): boolean {
  return admin.roles.some(({ role }) => role.key === SUPER_ADMIN_ROLE_KEY);
}

/** What the audit log keeps of an account: no email or other personal data beyond the name. */
function auditSnapshot(admin: AdminUserRow): Record<string, unknown> {
  return {
    displayName: admin.displayName,
    isActive: admin.isActive,
    isTwoFactorEnrolled: admin.totpEnrolledAt !== null,
    roles: admin.roles.map(({ role }) => role.key),
  };
}

export function createAdminUsersService({
  database,
  repository,
  roles,
  sessions,
  audit,
  inviteSender,
  adminOrigin,
  clock,
}: AdminUsersServiceDependencies): AdminUsersService {
  async function loadAdmin(client: Database, adminUserId: string): Promise<AdminUserRow> {
    const admin = await repository.findById(client, adminUserId);
    if (admin === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return admin;
  }

  /** Every requested role, or a validation error when one does not exist. */
  async function loadRoles(client: Database, roleIds: readonly string[]): Promise<RoleRow[]> {
    const unique = [...new Set(roleIds)];
    const found = await roles.findByIds(client, unique);
    if (found.length !== unique.length) {
      throw new ValidationError('VALIDATION_ERROR', 'One of the chosen roles does not exist.');
    }
    return found;
  }

  function requirePermissionsOf(
    actor: AdminSessionContext,
    roleRows: readonly RoleRow[],
    message: string,
  ): void {
    const missing = permissionsMissing(actor.permissions, roleRows.flatMap(permissionKeysOf));
    if (missing.length > 0) {
      throw new ForbiddenError('FORBIDDEN', message, { missingPermissions: missing });
    }
  }

  /** The admin's current roles must be within the actor's own permissions. */
  async function requireCanManage(
    client: Database,
    actor: AdminSessionContext,
    admin: AdminUserRow,
  ): Promise<void> {
    const current = await roles.findByIds(
      client,
      admin.roles.map(({ role }) => role.id),
    );
    requirePermissionsOf(
      actor,
      current,
      'You can only manage admins whose permissions you hold yourself.',
    );
  }

  async function requireAnotherSuperAdmin(
    transaction: Transaction,
    adminUserId: string,
  ): Promise<void> {
    await repository.lockSuperAdminRole(transaction);
    if ((await repository.countOtherActiveSuperAdmins(transaction, adminUserId)) === 0) {
      throw new BusinessRuleError(
        'LAST_SUPER_ADMIN',
        'At least one active Super Admin must remain. Make someone else Super Admin first.',
      );
    }
  }

  return {
    async list(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(
          { q: query.q, status: query.status },
          window,
        );
        return { items: items.map(toAdminUser), total };
      });
    },

    async get(adminUserId) {
      return toAdminUser(await loadAdmin(database, adminUserId));
    },

    async invite(actor, { email, displayName, roleIds }, context) {
      const now = clock.now();
      const token = generateToken();
      const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS);

      const created = await runInTransaction(database, async (transaction) => {
        const roleRows = await loadRoles(transaction, roleIds);
        requirePermissionsOf(
          actor,
          roleRows,
          'You can only give roles whose permissions you hold yourself.',
        );
        let admin: AdminUserRow;
        try {
          admin = await repository.create(transaction, { email, displayName, roleIds });
        } catch (error) {
          if (isUniqueConstraintError(error)) {
            throw new ConflictError('ALREADY_EXISTS', 'An admin with this email already exists.');
          }
          throw error;
        }
        await repository.replaceInvite(transaction, {
          adminUserId: admin.id,
          tokenHash: sha256Hex(token),
          expiresAt,
        });
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'admin_users.invited',
            entityType: 'admin_user',
            entityId: admin.id,
            summary: `Invited ${displayName}`,
            details: { after: auditSnapshot(admin) },
            context,
          },
          transaction,
        );
        return admin;
      });

      const inviteUrl = new URL('/reset-password', adminOrigin);
      inviteUrl.searchParams.set('token', token);
      await inviteSender.send({
        adminUserId: created.id,
        email: created.email,
        displayName: created.displayName,
        inviteUrl: inviteUrl.toString(),
        expiresAt,
      });
      return toAdminUser(created);
    },

    async update(actor, adminUserId, change, context) {
      const { after, endSessions } = await runInTransaction(database, async (transaction) => {
        const before = await loadAdmin(transaction, adminUserId);
        if (change.updatedAt !== undefined && change.updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await requireCanManage(transaction, actor, before);
        if (change.isActive === false && adminUserId === actor.adminUserId) {
          throw new BusinessRuleError(
            'BUSINESS_RULE_FAILED',
            'You cannot disable your own account.',
          );
        }

        let roleIds: string[] | undefined;
        let losesSuperAdmin = false;
        if (change.roleIds !== undefined) {
          const wanted = await loadRoles(transaction, change.roleIds);
          const { added, removed } = listChanges(
            before.roles.map(({ role }) => role.id),
            wanted.map((role) => role.id),
          );
          if (added.length > 0 || removed.length > 0) {
            requirePermissionsOf(
              actor,
              await roles.findByIds(transaction, [...added, ...removed]),
              'You can only give or take away roles whose permissions you hold yourself.',
            );
            roleIds = wanted.map((role) => role.id);
            losesSuperAdmin = !wanted.some((role) => role.key === SUPER_ADMIN_ROLE_KEY);
          }
        }
        const isDisabling = change.isActive === false && before.isActive;
        if (isDisabling) {
          losesSuperAdmin = true;
        }
        if (
          losesSuperAdmin &&
          isSuperAdmin(before) &&
          before.isActive &&
          before.passwordHash !== null
        ) {
          await requireAnotherSuperAdmin(transaction, adminUserId);
        }

        const isSaved = await repository.update(
          transaction,
          adminUserId,
          { displayName: change.displayName, isActive: change.isActive },
          before.updatedAt,
          clock.now(),
        );
        if (!isSaved) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        if (roleIds !== undefined) {
          await repository.setRoles(transaction, adminUserId, roleIds);
        }
        const saved = await loadAdmin(transaction, adminUserId);

        const isEnabling = change.isActive === true && !before.isActive;
        const isOnlyStatus = change.displayName === undefined && change.roleIds === undefined;
        let action: AuditAction = 'admin_users.updated';
        if (isOnlyStatus && isDisabling) {
          action = 'admin_users.disabled';
        } else if (isOnlyStatus && isEnabling) {
          action = 'admin_users.enabled';
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action,
            entityType: 'admin_user',
            entityId: adminUserId,
            summary: `Changed ${saved.displayName}`,
            details: { before: auditSnapshot(before), after: auditSnapshot(saved) },
            context,
          },
          transaction,
        );
        return { after: saved, endSessions: roleIds !== undefined || isDisabling };
      });

      if (endSessions) {
        await sessions.endAllOf(adminUserId);
      }
      return toAdminUser(after);
    },

    async resetTwoFactor(actor, adminUserId, context) {
      if (adminUserId === actor.adminUserId) {
        throw new BusinessRuleError(
          'BUSINESS_RULE_FAILED',
          'Use your own two-factor settings to move to a new device.',
        );
      }
      const after = await runInTransaction(database, async (transaction) => {
        const before = await loadAdmin(transaction, adminUserId);
        await requireCanManage(transaction, actor, before);
        await repository.clearTwoFactor(transaction, adminUserId);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'admin_users.two_factor_reset',
            entityType: 'admin_user',
            entityId: adminUserId,
            summary: `Reset two-factor of ${before.displayName}`,
            context,
          },
          transaction,
        );
        return loadAdmin(transaction, adminUserId);
      });
      await sessions.endAllOf(adminUserId);
      return toAdminUser(after);
    },
  };
}
