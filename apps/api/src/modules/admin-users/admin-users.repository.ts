/**
 * Database queries for admin accounts. Methods that change data take the caller's transaction, so the
 * change and its audit entry are saved together.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import { SUPER_ADMIN_ROLE_KEY } from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

/** The plain client for reads outside a transaction, or the transaction of a change. */
export type Database = DatabaseClient | Transaction;

/** What an emailed link is for: the first password of an invited admin, or a new one. */
export type AdminAuthTokenPurpose = 'INVITE' | 'PASSWORD_RESET';

export interface AdminUserRow {
  id: string;
  email: string;
  displayName: string;
  isActive: boolean;
  passwordHash: string | null;
  totpEnrolledAt: Date | null;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  roles: Array<{ role: { id: string; key: string; name: string } }>;
}

export interface AdminUserFilter {
  q?: string | undefined;
  status?: 'active' | 'disabled' | undefined;
}

export interface AdminUsersRepository {
  list(
    filter: AdminUserFilter,
    window: PageWindow,
  ): Promise<{ items: AdminUserRow[]; total: number }>;
  findById(database: Database, adminUserId: string): Promise<AdminUserRow | null>;
  create(
    transaction: Transaction,
    admin: { email: string; displayName: string; roleIds: readonly string[] },
  ): Promise<AdminUserRow>;
  /**
   * Remove the admin's unused links of this purpose (invite or password reset) and store a new one.
   * Returns the new link's id.
   */
  replaceToken(
    transaction: Transaction,
    token: {
      adminUserId: string;
      purpose: AdminAuthTokenPurpose;
      tokenHash: string;
      expiresAt: Date;
    },
  ): Promise<{ id: string }>;
  /**
   * Change the account if it still has the `updatedAt` the caller read. `false` when someone else
   * changed it first.
   */
  update(
    transaction: Transaction,
    adminUserId: string,
    change: { displayName?: string | undefined; isActive?: boolean | undefined },
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  setRoles(
    transaction: Transaction,
    adminUserId: string,
    roleIds: readonly string[],
  ): Promise<void>;
  /** Remove the secret, pending secret, last code step and recovery codes: the admin must enrol again. */
  clearTwoFactor(transaction: Transaction, adminUserId: string): Promise<void>;
  /**
   * Lock the Super Admin role row until the transaction ends, so two requests cannot each remove a
   * different "other" Super Admin at the same time.
   */
  lockSuperAdminRole(transaction: Transaction): Promise<void>;
  /** Super Admins other than this one who can sign in (active, not deleted, password set). */
  countOtherActiveSuperAdmins(transaction: Transaction, adminUserId: string): Promise<number>;
}

const ADMIN_USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  isActive: true,
  passwordHash: true,
  totpEnrolledAt: true,
  lockedUntil: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  roles: {
    select: { role: { select: { id: true, key: true, name: true } } },
    orderBy: { role: { name: 'asc' } },
  },
} as const;

export function createAdminUsersRepository(database: DatabaseClient): AdminUsersRepository {
  return {
    async list({ q, status }, window) {
      const where = {
        deletedAt: null,
        ...(status === undefined ? {} : { isActive: status === 'active' }),
        ...(q === undefined
          ? {}
          : {
              OR: [
                { email: { contains: q, mode: 'insensitive' as const } },
                { displayName: { contains: q, mode: 'insensitive' as const } },
              ],
            }),
      };
      const [items, total] = await Promise.all([
        database.adminUser.findMany({
          where,
          select: ADMIN_USER_SELECT,
          orderBy: [{ email: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.adminUser.count({ where }),
      ]);
      return { items, total };
    },

    async findById(client, adminUserId) {
      return client.adminUser.findFirst({
        where: { id: adminUserId, deletedAt: null },
        select: ADMIN_USER_SELECT,
      });
    },

    async create(transaction, { email, displayName, roleIds }) {
      return transaction.adminUser.create({
        data: {
          email,
          displayName,
          roles: { create: roleIds.map((roleId) => ({ roleId })) },
        },
        select: ADMIN_USER_SELECT,
      });
    },

    async replaceToken(transaction, { adminUserId, purpose, tokenHash, expiresAt }) {
      await transaction.adminAuthToken.deleteMany({
        where: { adminUserId, purpose, usedAt: null },
      });
      return transaction.adminAuthToken.create({
        data: { adminUserId, purpose, tokenHash, expiresAt },
        select: { id: true },
      });
    },

    async update(transaction, adminUserId, { displayName, isActive }, readUpdatedAt, now) {
      const { count } = await transaction.adminUser.updateMany({
        where: { id: adminUserId, deletedAt: null, updatedAt: readUpdatedAt },
        data: {
          ...(displayName === undefined ? {} : { displayName }),
          ...(isActive === undefined ? {} : { isActive }),
          updatedAt: now,
        },
      });
      return count === 1;
    },

    async setRoles(transaction, adminUserId, roleIds) {
      await transaction.adminUserRole.deleteMany({ where: { adminUserId } });
      await transaction.adminUserRole.createMany({
        data: roleIds.map((roleId) => ({ adminUserId, roleId })),
      });
    },

    async clearTwoFactor(transaction, adminUserId) {
      await transaction.adminUser.update({
        where: { id: adminUserId },
        data: {
          totpSecretEncrypted: null,
          totpPendingSecretEncrypted: null,
          totpEnrolledAt: null,
          totpLastUsedStep: null,
        },
      });
      await transaction.adminRecoveryCode.deleteMany({ where: { adminUserId } });
    },

    async lockSuperAdminRole(transaction) {
      await transaction.$queryRaw`SELECT id FROM roles WHERE key = ${SUPER_ADMIN_ROLE_KEY} FOR UPDATE`;
    },

    async countOtherActiveSuperAdmins(transaction, adminUserId) {
      return transaction.adminUser.count({
        where: {
          id: { not: adminUserId },
          isActive: true,
          deletedAt: null,
          passwordHash: { not: null },
          roles: { some: { role: { key: SUPER_ADMIN_ROLE_KEY } } },
        },
      });
    },
  };
}
