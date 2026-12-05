/**
 * Database queries for `site_settings`: one row per settings group. Methods that change data take the
 * caller's transaction.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';

import type { JsonObject } from '../../common/audit/index.js';

export type Database = DatabaseClient | Transaction;

export interface SiteSettingRow {
  id: string;
  groupKey: string;
  value: unknown;
  secretValueEncrypted: string | null;
  updatedAt: Date;
}

export interface SiteSettingChange {
  value: JsonObject;
  secretValueEncrypted: string | null;
  updatedByAdminId: string;
}

export interface SettingsRepository {
  findAll(database: Database): Promise<SiteSettingRow[]>;
  findByGroup(database: Database, groupKey: string): Promise<SiteSettingRow | null>;
  /** Create the row of a group that has never been saved. */
  create(
    transaction: Transaction,
    groupKey: string,
    change: SiteSettingChange,
    now: Date,
  ): Promise<SiteSettingRow>;
  /** Change the row if it still has the `updatedAt` the caller read; `null` when someone changed it first. */
  update(
    transaction: Transaction,
    groupKey: string,
    change: SiteSettingChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<SiteSettingRow | null>;
}

const ROW_SELECT = {
  id: true,
  groupKey: true,
  value: true,
  secretValueEncrypted: true,
  updatedAt: true,
} as const;

export function createSettingsRepository(): SettingsRepository {
  return {
    async findAll(database) {
      return database.siteSetting.findMany({ select: ROW_SELECT, orderBy: { groupKey: 'asc' } });
    },

    async findByGroup(database, groupKey) {
      return database.siteSetting.findUnique({ where: { groupKey }, select: ROW_SELECT });
    },

    async create(transaction, groupKey, change, now) {
      return transaction.siteSetting.create({
        data: { groupKey, ...change, createdAt: now, updatedAt: now },
        select: ROW_SELECT,
      });
    },

    async update(transaction, groupKey, change, readUpdatedAt, now) {
      const { count } = await transaction.siteSetting.updateMany({
        where: { groupKey, updatedAt: readUpdatedAt },
        data: { ...change, updatedAt: now },
      });
      if (count !== 1) {
        return null;
      }
      return transaction.siteSetting.findUnique({ where: { groupKey }, select: ROW_SELECT });
    },
  };
}
