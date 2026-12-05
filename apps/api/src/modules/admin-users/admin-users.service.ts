/**
 * Admin accounts: list, invite, change name, roles and status, reset two-factor, end every session, send
 * a password reset link (kyp/backend/auth-and-permissions.md sections 9 and 10).
 *
 * Rules:
 * - An admin can manage only accounts whose permissions they hold, and give or take away only roles whose
 *   permissions they hold (`permissionsMissing`). Super Admins hold everything.
 * - Nobody can disable their own account, reset their own two-factor, end all their own sessions from here
 *   or send themselves a reset link: My account has their own tools for that.
 * - At least one Super Admin who can sign in always remains (`LAST_SUPER_ADMIN`).
 * - A role or status change, and a two-factor reset, end every session of that admin after the change is
 *   saved, so the next request uses the new rights.
 * - Every change is audit-logged in its own transaction.
 * - The invite email is queued after the account is saved. If the queue cannot be reached the account
 *   still exists (status `INVITED`): the error is logged and "Resend invite" sends a new link.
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
  type SendEmailPayload,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditAction, AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { generateToken, sha256Hex } from '../../common/crypto/index.js';
import type { EmailOutbox } from '../../common/email/index.js';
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
import { RESET_LINK_LIFETIME_MS, type AdminSessionService } from '../admin-auth/index.js';
import { permissionKeysOf, toAdminUser } from './admin-users.mapper.js';
import type { AdminUserRow, AdminUsersRepository, Database } from './admin-users.repository.js';
import { adminStatusOf, listChanges, permissionsMissing } from './admin-users.rules.js';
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
  /** A new invite link for an admin who has not set a password yet; the old link stops working. */
  resendInvite(
    actor: AdminSessionContext,
    adminUserId: string,
    context: RequestContext,
  ): Promise<AdminUser>;
  /** Ends every session of the admin, on every device (a lost laptop). */
  endSessions(
    actor: AdminSessionContext,
    adminUserId: string,
    context: RequestContext,
  ): Promise<AdminUser>;
  /** Emails a 30-minute link to set a new password; older unused links stop working. */
  sendPasswordReset(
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
  emailOutbox: EmailOutbox;
  logger: Logger;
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
  emailOutbox,
  logger,
  adminOrigin,
  clock,
}: AdminUsersServiceDependencies): AdminUsersService {
  /** Store a new invite token (older unused ones stop working) and build the email that carries it. */
  async function createInvite(
    transaction: Transaction,
    admin: AdminUserRow,
  ): Promise<SendEmailPayload> {
    const token = generateToken();
    const expiresAt = new Date(clock.now().getTime() + INVITE_LIFETIME_MS);
    const invite = await repository.replaceToken(transaction, {
      adminUserId: admin.id,
      purpose: 'INVITE',
      tokenHash: sha256Hex(token),
      expiresAt,
    });
    const inviteUrl = new URL('/reset-password', adminOrigin);
    inviteUrl.searchParams.set('token', token);
    return {
      template: 'admin-invite',
      to: admin.email,
      dedupeKey: `admin-invite:${invite.id}`,
      variables: {
        displayName: admin.displayName,
        inviteUrl: inviteUrl.toString(),
        expiresAt: expiresAt.toISOString(),
      },
    };
  }

  /** Like the "forgot password" link, but asked for by another admin. */
  async function createPasswordReset(
    transaction: Transaction,
    admin: AdminUserRow,
  ): Promise<SendEmailPayload> {
    const token = generateToken();
    const expiresAt = new Date(clock.now().getTime() + RESET_LINK_LIFETIME_MS);
    const reset = await repository.replaceToken(transaction, {
      adminUserId: admin.id,
      purpose: 'PASSWORD_RESET',
      tokenHash: sha256Hex(token),
      expiresAt,
    });
    const resetUrl = new URL('/reset-password', adminOrigin);
    resetUrl.searchParams.set('token', token);
    return {
      template: 'admin-password-reset',
      to: admin.email,
      dedupeKey: `admin-password-reset:${reset.id}`,
      variables: {
        displayName: admin.displayName,
        resetUrl: resetUrl.toString(),
        expiresAt: expiresAt.toISOString(),
      },
    };
  }

  function refuseSelf(actor: AdminSessionContext, adminUserId: string, message: string): void {
    if (adminUserId === actor.adminUserId) {
      throw new BusinessRuleError('BUSINESS_RULE_FAILED', message);
    }
  }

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
      const { created, inviteEmail } = await runInTransaction(database, async (transaction) => {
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
        const inviteEmail = await createInvite(transaction, admin);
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
        return { created: admin, inviteEmail };
      });

      try {
        await emailOutbox.send(inviteEmail, { requestId: context.requestId });
      } catch (error) {
        logger.error(
          { err: error, adminUserId: created.id },
          'the invite email could not be queued; "Resend invite" sends a new one',
        );
      }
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
      refuseSelf(actor, adminUserId, 'Use your own two-factor settings to move to a new device.');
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

    async resendInvite(actor, adminUserId, context) {
      const { admin, inviteEmail } = await runInTransaction(database, async (transaction) => {
        const found = await loadAdmin(transaction, adminUserId);
        await requireCanManage(transaction, actor, found);
        if (adminStatusOf(found) !== 'INVITED') {
          throw new BusinessRuleError(
            'BUSINESS_RULE_FAILED',
            'Only an active admin who has not set a password yet can get a new invite.',
          );
        }
        const email = await createInvite(transaction, found);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'admin_users.invite_resent',
            entityType: 'admin_user',
            entityId: adminUserId,
            summary: `Sent a new invite to ${found.displayName}`,
            context,
          },
          transaction,
        );
        return { admin: found, inviteEmail: email };
      });
      // Here the admin asked for the email, so a queue failure is their answer (503).
      await emailOutbox.send(inviteEmail, { requestId: context.requestId });
      return toAdminUser(admin);
    },

    async endSessions(actor, adminUserId, context) {
      refuseSelf(actor, adminUserId, 'Use My account to end your own sessions.');
      const admin = await runInTransaction(database, async (transaction) => {
        const found = await loadAdmin(transaction, adminUserId);
        await requireCanManage(transaction, actor, found);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'admin_users.sessions_ended',
            entityType: 'admin_user',
            entityId: adminUserId,
            summary: `Signed ${found.displayName} out everywhere`,
            context,
          },
          transaction,
        );
        return found;
      });
      await sessions.endAllOf(adminUserId);
      return toAdminUser(admin);
    },

    async sendPasswordReset(actor, adminUserId, context) {
      refuseSelf(actor, adminUserId, 'Use My account to change your own password.');
      const { admin, resetEmail } = await runInTransaction(database, async (transaction) => {
        const found = await loadAdmin(transaction, adminUserId);
        await requireCanManage(transaction, actor, found);
        if (adminStatusOf(found) !== 'ACTIVE') {
          throw new BusinessRuleError(
            'BUSINESS_RULE_FAILED',
            'Only an active admin who has set a password can get a reset link. Send an invite instead.',
          );
        }
        const email = await createPasswordReset(transaction, found);
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'admin_users.password_reset_sent',
            entityType: 'admin_user',
            entityId: adminUserId,
            summary: `Sent a password reset link to ${found.displayName}`,
            context,
          },
          transaction,
        );
        return { admin: found, resetEmail: email };
      });
      // The admin asked for the email, so a queue failure is their answer (503).
      await emailOutbox.send(resetEmail, { requestId: context.requestId });
      return toAdminUser(admin);
    },
  };
}
