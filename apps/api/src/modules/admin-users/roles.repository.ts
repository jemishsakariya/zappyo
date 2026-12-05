/** Database queries for roles and their permissions. */
import type { DatabaseClient, Transaction } from '@zappyo/database';

import type { PageWindow } from '../../common/http/paginate.js';
import type { Database } from './admin-users.repository.js';

export interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string;
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
  permissions: Array<{ permission: { key: string } }>;
  _count: { adminUsers: number };
}

export interface RolesRepository {
  list(window: PageWindow): Promise<{ items: RoleRow[]; total: number }>;
  findById(database: Database, roleId: string): Promise<RoleRow | null>;
  findByIds(database: Database, roleIds: readonly string[]): Promise<RoleRow[]>;
  create(
    transaction: Transaction,
    role: { key: string; name: string; description: string; permissionKeys: readonly string[] },
  ): Promise<RoleRow>;
  /** Change the role if it still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    roleId: string,
    change: { name?: string | undefined; description?: string | undefined },
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  setPermissions(
    transaction: Transaction,
    roleId: string,
    permissionKeys: readonly string[],
  ): Promise<void>;
  delete(transaction: Transaction, roleId: string): Promise<void>;
  /** Ids of the admins who hold the role. */
  holderIds(database: Database, roleId: string): Promise<string[]>;
}

const ROLE_SELECT = {
  id: true,
  key: true,
  name: true,
  description: true,
  isSystem: true,
  createdAt: true,
  updatedAt: true,
  permissions: {
    select: { permission: { select: { key: true } } },
    orderBy: { permission: { key: 'asc' } },
  },
  _count: { select: { adminUsers: true } },
} as const;

async function permissionIdsOf(
  transaction: Transaction,
  permissionKeys: readonly string[],
): Promise<string[]> {
  const permissions = await transaction.permission.findMany({
    where: { key: { in: [...permissionKeys] } },
    select: { id: true },
  });
  if (permissions.length !== permissionKeys.length) {
    // The keys were checked against the permission list; a missing row means the seed has not run.
    throw new Error('Some permissions are missing from the database. Run pnpm db:seed.');
  }
  return permissions.map((permission) => permission.id);
}

export function createRolesRepository(database: DatabaseClient): RolesRepository {
  return {
    async list(window) {
      const [items, total] = await Promise.all([
        database.role.findMany({
          select: ROLE_SELECT,
          orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.role.count(),
      ]);
      return { items, total };
    },

    async findById(client, roleId) {
      return client.role.findUnique({ where: { id: roleId }, select: ROLE_SELECT });
    },

    async findByIds(client, roleIds) {
      return client.role.findMany({ where: { id: { in: [...roleIds] } }, select: ROLE_SELECT });
    },

    async create(transaction, { key, name, description, permissionKeys }) {
      const permissionIds = await permissionIdsOf(transaction, permissionKeys);
      return transaction.role.create({
        data: {
          key,
          name,
          description,
          permissions: { create: permissionIds.map((permissionId) => ({ permissionId })) },
        },
        select: ROLE_SELECT,
      });
    },

    async update(transaction, roleId, { name, description }, readUpdatedAt, now) {
      const { count } = await transaction.role.updateMany({
        where: { id: roleId, updatedAt: readUpdatedAt },
        data: {
          ...(name === undefined ? {} : { name }),
          ...(description === undefined ? {} : { description }),
          updatedAt: now,
        },
      });
      return count === 1;
    },

    async setPermissions(transaction, roleId, permissionKeys) {
      const permissionIds = await permissionIdsOf(transaction, permissionKeys);
      await transaction.rolePermission.deleteMany({ where: { roleId } });
      await transaction.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
      });
    },

    async delete(transaction, roleId) {
      await transaction.role.delete({ where: { id: roleId } });
    },

    async holderIds(client, roleId) {
      const links = await client.adminUserRole.findMany({
        where: { roleId },
        select: { adminUserId: true },
      });
      return links.map((link) => link.adminUserId);
    },
  };
}
