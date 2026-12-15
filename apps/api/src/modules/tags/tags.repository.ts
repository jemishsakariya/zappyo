/**
 * Database queries for tags. Methods that change data take the caller's transaction. Soft-deleted tags are
 * never returned.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { TAG_SORT_FIELDS } from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

export type Database = DatabaseClient | Transaction;

export interface TagRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  isVisible: boolean;
  isIndexable: boolean;
  gamesCount: bigint;
  createdAt: Date;
  updatedAt: Date;
  /** Links to games that are not in the bin, of any status. */
  _count: { games: number };
}

export interface TagFields {
  slug: string;
  name: string;
  description: string;
  isVisible: boolean;
  isIndexable: boolean;
}

/** A partial change; a field left out (or `undefined`) keeps its value. */
export type TagChange = { [Field in keyof TagFields]?: TagFields[Field] | undefined };

export interface TagListFilter {
  q?: string | undefined;
  sort: { field: (typeof TAG_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

export interface TagsRepository {
  list(filter: TagListFilter, window: PageWindow): Promise<{ items: TagRow[]; total: number }>;
  findById(database: Database, tagId: string): Promise<TagRow | null>;
  create(transaction: Transaction, fields: TagFields): Promise<TagRow>;
  /** Change the tag if it still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    tagId: string,
    change: TagChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** Give every game of `fromId` the tag `toId` instead; a game that has both keeps `toId` once. */
  moveGames(transaction: Transaction, fromId: string, toId: string, now: Date): Promise<void>;
  /** Take the tag off every game. */
  removeFromGames(transaction: Transaction, tagId: string): Promise<void>;
  /** Recount `games_count` (published games, not in the bin, not disabled). */
  recountGames(transaction: Transaction, tagId: string): Promise<void>;
  softDelete(transaction: Transaction, tagId: string, now: Date): Promise<void>;
}

const TAG_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  isVisible: true,
  isIndexable: true,
  gamesCount: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { games: { where: { game: { deletedAt: null } } } } },
} as const;

/** The fields of a change that are set; Prisma's types do not accept `undefined` for them. */
function definedFieldsOf(change: TagChange): Partial<TagFields> {
  const { slug, name, description, isVisible, isIndexable } = change;
  return {
    ...(slug === undefined ? {} : { slug }),
    ...(name === undefined ? {} : { name }),
    ...(description === undefined ? {} : { description }),
    ...(isVisible === undefined ? {} : { isVisible }),
    ...(isIndexable === undefined ? {} : { isIndexable }),
  };
}

export function createTagsRepository(database: DatabaseClient): TagsRepository {
  return {
    async list({ q, sort }, window) {
      const where = {
        deletedAt: null,
        ...(q === undefined
          ? {}
          : {
              OR: [
                { name: { contains: q, mode: 'insensitive' as const } },
                { slug: { contains: q, mode: 'insensitive' as const } },
              ],
            }),
      };
      const [items, total] = await Promise.all([
        database.tag.findMany({
          where,
          select: TAG_SELECT,
          orderBy: [{ [sort.field]: sort.direction }, { id: 'asc' }],
          skip: window.skip,
          take: window.take,
        }),
        database.tag.count({ where }),
      ]);
      return { items, total };
    },

    async findById(client, tagId) {
      return client.tag.findFirst({ where: { id: tagId, deletedAt: null }, select: TAG_SELECT });
    },

    async create(transaction, fields) {
      return transaction.tag.create({ data: fields, select: TAG_SELECT });
    },

    async update(transaction, tagId, change, readUpdatedAt, now) {
      const { count } = await transaction.tag.updateMany({
        where: { id: tagId, deletedAt: null, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async moveGames(transaction, fromId, toId, now) {
      await transaction.$executeRaw`
        INSERT INTO game_tags (game_id, tag_id, created_at, updated_at)
        SELECT game_id, ${toId}::uuid, ${now}, ${now} FROM game_tags WHERE tag_id = ${fromId}::uuid
        ON CONFLICT DO NOTHING`;
      await transaction.gameTag.deleteMany({ where: { tagId: fromId } });
    },

    async removeFromGames(transaction, tagId) {
      await transaction.gameTag.deleteMany({ where: { tagId } });
    },

    async recountGames(transaction, tagId) {
      await transaction.$executeRaw`
        UPDATE tags SET games_count = (
          SELECT count(*) FROM game_tags gt JOIN games g ON g.id = gt.game_id
          WHERE gt.tag_id = ${tagId}::uuid AND g.status = 'PUBLISHED' AND g.deleted_at IS NULL
            AND NOT g.is_disabled
        )
        WHERE id = ${tagId}::uuid`;
    },

    async softDelete(transaction, tagId, now) {
      await transaction.tag.update({
        where: { id: tagId },
        data: { deletedAt: now, updatedAt: now },
      });
    },
  };
}
