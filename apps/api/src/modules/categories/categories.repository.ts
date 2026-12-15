/**
 * Database queries for categories. Methods that change data take the caller's transaction. Soft-deleted
 * categories are never returned.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';

import type { MediaAssetUrlFields } from '../../common/media/media-urls.js';

export type Database = DatabaseClient | Transaction;

export interface CategoryRow {
  id: string;
  slug: string;
  name: string;
  parentId: string | null;
  descriptionHtml: string;
  iconMediaId: string | null;
  bannerMediaId: string | null;
  colorHue: number | null;
  isVisible: boolean;
  isFeatured: boolean;
  isIndexable: boolean;
  sortOrder: number;
  gamesCount: bigint;
  createdAt: Date;
  updatedAt: Date;
  /** Links to games that are not in the bin, of any status. */
  _count: { games: number };
  iconMedia: MediaAssetUrlFields | null;
  bannerMedia: MediaAssetUrlFields | null;
}

export interface CategoryFields {
  slug: string;
  name: string;
  parentId: string | null;
  descriptionHtml: string;
  iconMediaId: string | null;
  bannerMediaId: string | null;
  colorHue: number | null;
  isVisible: boolean;
  isFeatured: boolean;
  isIndexable: boolean;
}

/** A partial change; a field left out (or `undefined`) keeps its value. */
export type CategoryChange = {
  [Field in keyof CategoryFields]?: CategoryFields[Field] | undefined;
};

export interface CategoriesRepository {
  listAll(database: Database): Promise<CategoryRow[]>;
  findById(database: Database, categoryId: string): Promise<CategoryRow | null>;
  count(database: Database): Promise<number>;
  create(
    transaction: Transaction,
    fields: CategoryFields & { sortOrder: number },
  ): Promise<CategoryRow>;
  /** Change the category if it still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    categoryId: string,
    change: CategoryChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  setSortOrders(transaction: Transaction, orderedIds: readonly string[], now: Date): Promise<void>;
  /** Give every game of `fromId` the category `toId` instead (once), primary category included. */
  moveGames(transaction: Transaction, fromId: string, toId: string, now: Date): Promise<void>;
  /** Recount `games_count` (published games, not in the bin, not disabled) for these categories. */
  recountGames(transaction: Transaction, categoryIds: readonly string[]): Promise<void>;
  softDelete(transaction: Transaction, categoryId: string, now: Date): Promise<void>;
  /** The ids, from those given, of images in the library that are not in the bin. */
  existingImageIds(database: Database, mediaIds: readonly string[]): Promise<string[]>;
  /** Only one tree change at a time, so two moves can never build a loop between them. */
  lockTree(transaction: Transaction): Promise<void>;
}

/** The media columns that become an asset summary with URLs (`toMediaAssetSummary`). */
const ASSET_URL_SELECT = {
  id: true,
  kind: true,
  status: true,
  width: true,
  height: true,
  altText: true,
  variants: true,
} as const;

const CATEGORY_SELECT = {
  id: true,
  slug: true,
  name: true,
  parentId: true,
  descriptionHtml: true,
  iconMediaId: true,
  bannerMediaId: true,
  colorHue: true,
  isVisible: true,
  isFeatured: true,
  isIndexable: true,
  sortOrder: true,
  gamesCount: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { games: { where: { game: { deletedAt: null } } } } },
  iconMedia: { select: ASSET_URL_SELECT },
  bannerMedia: { select: ASSET_URL_SELECT },
} as const;

/** The fields of a change that are set; Prisma's types do not accept `undefined` for them. */
function definedFieldsOf(change: CategoryChange): Partial<CategoryFields> {
  const { slug, name, parentId, descriptionHtml, iconMediaId, bannerMediaId, colorHue } = change;
  const { isVisible, isFeatured, isIndexable } = change;
  return {
    ...(slug === undefined ? {} : { slug }),
    ...(name === undefined ? {} : { name }),
    ...(parentId === undefined ? {} : { parentId }),
    ...(descriptionHtml === undefined ? {} : { descriptionHtml }),
    ...(iconMediaId === undefined ? {} : { iconMediaId }),
    ...(bannerMediaId === undefined ? {} : { bannerMediaId }),
    ...(colorHue === undefined ? {} : { colorHue }),
    ...(isVisible === undefined ? {} : { isVisible }),
    ...(isFeatured === undefined ? {} : { isFeatured }),
    ...(isIndexable === undefined ? {} : { isIndexable }),
  };
}

export function createCategoriesRepository(): CategoriesRepository {
  return {
    async listAll(database) {
      return database.category.findMany({
        where: { deletedAt: null },
        select: CATEGORY_SELECT,
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      });
    },

    async findById(database, categoryId) {
      return database.category.findFirst({
        where: { id: categoryId, deletedAt: null },
        select: CATEGORY_SELECT,
      });
    },

    async count(database) {
      return database.category.count({ where: { deletedAt: null } });
    },

    async create(transaction, fields) {
      return transaction.category.create({ data: fields, select: CATEGORY_SELECT });
    },

    async update(transaction, categoryId, change, readUpdatedAt, now) {
      const { count } = await transaction.category.updateMany({
        where: { id: categoryId, deletedAt: null, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async setSortOrders(transaction, orderedIds, now) {
      for (const [index, id] of orderedIds.entries()) {
        await transaction.category.update({
          where: { id },
          data: { sortOrder: index, updatedAt: now },
        });
      }
    },

    async moveGames(transaction, fromId, toId, now) {
      await transaction.$executeRaw`
        INSERT INTO game_categories (game_id, category_id, created_at, updated_at)
        SELECT game_id, ${toId}::uuid, ${now}, ${now} FROM game_categories WHERE category_id = ${fromId}::uuid
        ON CONFLICT DO NOTHING`;
      await transaction.gameCategory.deleteMany({ where: { categoryId: fromId } });
      await transaction.game.updateMany({
        where: { primaryCategoryId: fromId },
        data: { primaryCategoryId: toId },
      });
    },

    async recountGames(transaction, categoryIds) {
      for (const categoryId of categoryIds) {
        await transaction.$executeRaw`
          UPDATE categories SET games_count = (
            SELECT count(*) FROM game_categories gc JOIN games g ON g.id = gc.game_id
            WHERE gc.category_id = ${categoryId}::uuid AND g.status = 'PUBLISHED' AND g.deleted_at IS NULL
            AND NOT g.is_disabled
          )
          WHERE id = ${categoryId}::uuid`;
      }
    },

    async softDelete(transaction, categoryId, now) {
      await transaction.category.update({
        where: { id: categoryId },
        data: { deletedAt: now, updatedAt: now },
      });
    },

    async existingImageIds(database, mediaIds) {
      if (mediaIds.length === 0) {
        return [];
      }
      const found = await database.mediaAsset.findMany({
        where: { id: { in: [...mediaIds] }, deletedAt: null, kind: 'IMAGE' },
        select: { id: true },
      });
      return found.map((asset) => asset.id);
    },

    async lockTree(transaction) {
      await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('zappyo:categories-tree'))`;
    },
  };
}
