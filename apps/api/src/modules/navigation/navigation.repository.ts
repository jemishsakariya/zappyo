/**
 * Database queries for navigation menus and their items (kyp/backend/database-design.md,
 * `navigation_menus` and `navigation_items`). Methods that change data take the caller's transaction.
 * Items are always read in their order.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { NavigationLinkType, NavigationLocation } from '@zappyo/validation';

export type Database = DatabaseClient | Transaction;

const IN_ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

const MENU_SELECT = {
  id: true,
  key: true,
  location: true,
  title: true,
  isVisible: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
  items: {
    select: {
      id: true,
      label: true,
      linkType: true,
      target: true,
      icon: true,
      opensNewTab: true,
      isVisible: true,
      sortOrder: true,
    },
    orderBy: IN_ORDER,
  },
};

export interface NavigationItemRow {
  id: string;
  label: string;
  linkType: NavigationLinkType;
  target: string;
  icon: string | null;
  opensNewTab: boolean;
  isVisible: boolean;
  sortOrder: number;
}

export interface NavigationMenuRow {
  id: string;
  key: string;
  location: NavigationLocation;
  title: string;
  isVisible: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  items: NavigationItemRow[];
}

/** A category, page or collection a menu item may point at. */
export interface LinkTargetRow {
  id: string;
  name: string;
  slug: string;
  /** For pages and collections: `PUBLISHED`. Categories are checked against the public tree instead. */
  isPublished: boolean;
}

export interface NewNavigationItem {
  label: string;
  linkType: NavigationLinkType;
  target: string;
  icon: string | null;
  opensNewTab: boolean;
  isVisible: boolean;
}

export interface NavigationRepository {
  /** Every menu, by location and then in order. */
  listMenus(client: Database): Promise<NavigationMenuRow[]>;
  findMenu(client: Database, menuId: string): Promise<NavigationMenuRow | null>;
  keyExists(client: Database, key: string): Promise<boolean>;
  /** The next free place after the menus of the location. */
  nextMenuOrder(client: Database, location: NavigationLocation): Promise<number>;
  createMenu(
    transaction: Transaction,
    fields: {
      key: string;
      location: NavigationLocation;
      title: string;
      isVisible: boolean;
      sortOrder: number;
    },
  ): Promise<string>;
  /** Changes the menu when it still has `updatedAt`; `false` when someone changed it since. */
  updateMenu(
    transaction: Transaction,
    menuId: string,
    updatedAt: Date,
    fields: { title?: string; isVisible?: boolean; sortOrder?: number; updatedAt?: Date },
  ): Promise<boolean>;
  deleteMenu(transaction: Transaction, menuId: string): Promise<void>;
  /** Replaces every item of the menu with these, in this order. */
  replaceItems(
    transaction: Transaction,
    menuId: string,
    items: readonly NewNavigationItem[],
  ): Promise<void>;
  /** Every category, page and collection that is not deleted, by name, at most `limit` of each. */
  listTargets(
    client: Database,
    limit: number,
  ): Promise<{ categoryIds: string[]; pageIds: string[]; collectionIds: string[] }>;
  /** The categories, pages and collections with these ids that are not deleted. */
  findTargets(
    client: Database,
    ids: {
      categoryIds: readonly string[];
      pageIds: readonly string[];
      collectionIds: readonly string[];
    },
  ): Promise<{
    categories: LinkTargetRow[];
    pages: LinkTargetRow[];
    collections: LinkTargetRow[];
  }>;
}

export function createNavigationRepository(): NavigationRepository {
  return {
    listMenus(client) {
      return client.navigationMenu.findMany({
        select: MENU_SELECT,
        orderBy: [{ location: 'asc' }, ...IN_ORDER],
      });
    },

    findMenu(client, menuId) {
      return client.navigationMenu.findUnique({ where: { id: menuId }, select: MENU_SELECT });
    },

    async keyExists(client, key) {
      return (await client.navigationMenu.count({ where: { key } })) > 0;
    },

    async nextMenuOrder(client, location) {
      const { _max } = await client.navigationMenu.aggregate({
        where: { location },
        _max: { sortOrder: true },
      });
      return _max.sortOrder === null ? 0 : _max.sortOrder + 1;
    },

    async createMenu(transaction, fields) {
      const { id } = await transaction.navigationMenu.create({
        data: fields,
        select: { id: true },
      });
      return id;
    },

    async updateMenu(transaction, menuId, updatedAt, fields) {
      const { count } = await transaction.navigationMenu.updateMany({
        where: { id: menuId, updatedAt },
        data: fields,
      });
      return count === 1;
    },

    async deleteMenu(transaction, menuId) {
      await transaction.navigationMenu.delete({ where: { id: menuId } });
    },

    async replaceItems(transaction, menuId, items) {
      await transaction.navigationItem.deleteMany({ where: { menuId } });
      await transaction.navigationItem.createMany({
        data: items.map((item, sortOrder) => ({ ...item, menuId, sortOrder })),
      });
    },

    async listTargets(client, limit) {
      const [categories, pages, collections] = await Promise.all([
        client.category.findMany({
          where: { deletedAt: null },
          select: { id: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: limit,
        }),
        client.contentPage.findMany({
          where: { deletedAt: null },
          select: { id: true },
          orderBy: [{ title: 'asc' }, { id: 'asc' }],
          take: limit,
        }),
        client.collection.findMany({
          where: { deletedAt: null },
          select: { id: true },
          orderBy: [{ title: 'asc' }, { id: 'asc' }],
          take: limit,
        }),
      ]);
      return {
        categoryIds: categories.map((row) => row.id),
        pageIds: pages.map((row) => row.id),
        collectionIds: collections.map((row) => row.id),
      };
    },

    async findTargets(client, { categoryIds, pageIds, collectionIds }) {
      const [categories, pages, collections] = await Promise.all([
        client.category.findMany({
          where: { id: { in: [...categoryIds] }, deletedAt: null },
          select: { id: true, name: true, slug: true },
        }),
        client.contentPage.findMany({
          where: { id: { in: [...pageIds] }, deletedAt: null },
          select: { id: true, title: true, slug: true, status: true },
        }),
        client.collection.findMany({
          where: { id: { in: [...collectionIds] }, deletedAt: null },
          select: { id: true, title: true, slug: true, status: true },
        }),
      ]);
      return {
        categories: categories.map((row) => ({ ...row, isPublished: true })),
        pages: pages.map((row) => ({
          id: row.id,
          name: row.title,
          slug: row.slug,
          isPublished: row.status === 'PUBLISHED',
        })),
        collections: collections.map((row) => ({
          id: row.id,
          name: row.title,
          slug: row.slug,
          isPublished: row.status === 'PUBLISHED',
        })),
      };
    },
  };
}
