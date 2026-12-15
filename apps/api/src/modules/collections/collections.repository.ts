/**
 * Database queries for collections, for admins and the public (decision BE-0016). Methods that change data
 * take the caller's transaction. Soft-deleted collections are never returned, and games in the bin are never
 * listed in a collection (their place is kept until they are restored or deleted forever).
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { COLLECTION_SORT_FIELDS, CollectionStatus, GameStatus } from '@zappyo/validation';

import { PUBLIC_GAME_WHERE, type GameWhere } from '../../common/catalogue/public-games.js';
import type { PageWindow } from '../../common/http/paginate.js';
import type { MediaAssetUrlFields } from '../../common/media/media-urls.js';

export type Database = DatabaseClient | Transaction;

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

/** A game in the list: not in the bin. */
const LISTED_GAME = { deletedAt: null } as const;

const SUMMARY_SELECT = {
  id: true,
  slug: true,
  title: true,
  status: true,
  isIndexable: true,
  coverMediaId: true,
  coverMedia: { select: ASSET_URL_SELECT },
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { games: { where: { game: LISTED_GAME } } } },
} as const;

const DETAIL_SELECT = { ...SUMMARY_SELECT, descriptionHtml: true } as const;

async function findSummaryRows(
  database: Database,
  where: object,
  window: PageWindow,
  orderBy: object[],
) {
  return database.collection.findMany({
    where: { deletedAt: null, ...where },
    select: SUMMARY_SELECT,
    orderBy,
    skip: window.skip,
    take: window.take,
  });
}

export type CollectionSummaryRow = Awaited<ReturnType<typeof findSummaryRows>>[number];
export type CollectionRow = CollectionSummaryRow & { descriptionHtml: string };

/** One game of a collection, as the admin editor lists it. */
export interface CollectionGameRow {
  id: string;
  slug: string;
  title: string;
  status: GameStatus;
  isVisibleToPlayers: boolean;
  thumbnail: MediaAssetUrlFields | null;
}

export interface CollectionFields {
  slug: string;
  title: string;
  descriptionHtml: string;
  coverMediaId: string | null;
  status: CollectionStatus;
  isIndexable: boolean;
}

/** A partial change; a field left out (or `undefined`) keeps its value. */
export type CollectionChange = {
  [Field in keyof CollectionFields]?: CollectionFields[Field] | undefined;
};

export interface CollectionListFilter {
  q?: string | undefined;
  status?: CollectionStatus | undefined;
  sort: { field: (typeof COLLECTION_SORT_FIELDS)[number]; direction: 'asc' | 'desc' };
}

/** A published collection as the public list shows it. */
export interface PublicCollectionRow {
  id: string;
  slug: string;
  title: string;
  descriptionHtml: string;
  isIndexable: boolean;
  publishedAt: Date | null;
  coverMedia: { status: string; altText: string; variants: unknown } | null;
  /** Games in the collection the public may see. */
  publicGamesCount: number;
}

const PUBLIC_SELECT = {
  id: true,
  slug: true,
  title: true,
  descriptionHtml: true,
  isIndexable: true,
  publishedAt: true,
  coverMedia: { select: { status: true, altText: true, variants: true } },
  _count: { select: { games: { where: { game: PUBLIC_GAME_WHERE } } } },
} as const;

/** Published and not deleted. Publishing always sets `publishedAt`; a row without one is left out. */
const PUBLISHED_COLLECTION = {
  status: 'PUBLISHED',
  deletedAt: null,
  publishedAt: { not: null },
} as const;

function toPublicRow({
  _count,
  ...row
}: Awaited<ReturnType<typeof findPublicRows>>[number]): PublicCollectionRow {
  return { ...row, publicGamesCount: _count.games };
}

async function findPublicRows(database: DatabaseClient, window: PageWindow) {
  return database.collection.findMany({
    where: PUBLISHED_COLLECTION,
    select: PUBLIC_SELECT,
    orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    skip: window.skip,
    take: window.take,
  });
}

/** The fields of a change that are set; Prisma's types do not accept `undefined` for them. */
function definedFieldsOf(
  change: CollectionChange & { publishedAt?: Date | undefined },
): Partial<CollectionFields> & { publishedAt?: Date } {
  const { slug, title, descriptionHtml, coverMediaId, status, isIndexable, publishedAt } = change;
  return {
    ...(slug === undefined ? {} : { slug }),
    ...(title === undefined ? {} : { title }),
    ...(descriptionHtml === undefined ? {} : { descriptionHtml }),
    ...(coverMediaId === undefined ? {} : { coverMediaId }),
    ...(status === undefined ? {} : { status }),
    ...(isIndexable === undefined ? {} : { isIndexable }),
    ...(publishedAt === undefined ? {} : { publishedAt }),
  };
}

export interface CollectionsRepository {
  list(
    filter: CollectionListFilter,
    window: PageWindow,
  ): Promise<{ items: CollectionSummaryRow[]; total: number }>;
  findById(database: Database, collectionId: string): Promise<CollectionRow | null>;
  /** The games of a collection in order, games in the bin left out. */
  findGames(database: Database, collectionId: string): Promise<CollectionGameRow[]>;
  create(
    transaction: Transaction,
    fields: CollectionFields,
    publishedAt: Date | null,
  ): Promise<{ id: string }>;
  /** Change the collection if it still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    collectionId: string,
    change: CollectionChange & { publishedAt?: Date | undefined },
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  /** Of these ids, the games that exist and are not in the bin. */
  existingGameIds(database: Database, gameIds: readonly string[]): Promise<string[]>;
  /**
   * Make these games the collection's list, in this order. Links to games in the bin are kept, with their
   * old position, so a restored game comes back.
   */
  replaceGames(
    transaction: Transaction,
    collectionId: string,
    gameIds: readonly string[],
  ): Promise<void>;
  existingImageIds(database: Database, mediaIds: readonly string[]): Promise<string[]>;
  softDelete(transaction: Transaction, collectionId: string, now: Date): Promise<void>;
  /** Published collections, newest first, with their public game counts. */
  findPublishedPage(
    database: DatabaseClient,
    window: PageWindow,
  ): Promise<{ rows: PublicCollectionRow[]; total: number }>;
  findPublishedBySlug(database: DatabaseClient, slug: string): Promise<PublicCollectionRow | null>;
  /** One page of the ids of a collection's public games, in the collection's order. */
  findPublicGameIds(
    database: DatabaseClient,
    collectionId: string,
    window: PageWindow,
  ): Promise<string[]>;
}

export function createCollectionsRepository(database: DatabaseClient): CollectionsRepository {
  return {
    async list({ q, status, sort }, window) {
      const where = {
        ...(status === undefined ? {} : { status }),
        ...(q === undefined
          ? {}
          : {
              OR: [
                { title: { contains: q, mode: 'insensitive' as const } },
                { slug: { contains: q.toLowerCase() } },
              ],
            }),
      };
      const orderBy = [{ [sort.field]: sort.direction }, { id: 'asc' as const }];
      const [items, total] = await Promise.all([
        findSummaryRows(database, where, window, orderBy),
        database.collection.count({ where: { deletedAt: null, ...where } }),
      ]);
      return { items, total };
    },

    async findById(client, collectionId) {
      return client.collection.findFirst({
        where: { id: collectionId, deletedAt: null },
        select: DETAIL_SELECT,
      });
    },

    async findGames(client, collectionId) {
      const links = await client.collectionGame.findMany({
        where: { collectionId, game: LISTED_GAME },
        orderBy: [{ sortOrder: 'asc' }, { gameId: 'asc' }],
        select: {
          game: {
            select: {
              id: true,
              slug: true,
              title: true,
              status: true,
              media: {
                where: { role: 'THUMBNAIL' },
                select: { mediaAsset: { select: ASSET_URL_SELECT } },
              },
            },
          },
        },
      });
      const ids = links.map((link) => link.game.id);
      const visible = new Set(
        ids.length === 0
          ? []
          : (
              await client.game.findMany({
                where: { AND: [{ id: { in: ids } }, PUBLIC_GAME_WHERE] } satisfies GameWhere,
                select: { id: true },
              })
            ).map((game) => game.id),
      );
      return links.map(({ game }) => ({
        id: game.id,
        slug: game.slug,
        title: game.title,
        status: game.status,
        isVisibleToPlayers: visible.has(game.id),
        thumbnail: game.media[0]?.mediaAsset ?? null,
      }));
    },

    async create(transaction, fields, publishedAt) {
      return transaction.collection.create({
        data: { ...fields, publishedAt },
        select: { id: true },
      });
    },

    async update(transaction, collectionId, change, readUpdatedAt, now) {
      const { count } = await transaction.collection.updateMany({
        where: { id: collectionId, deletedAt: null, updatedAt: readUpdatedAt },
        data: { ...definedFieldsOf(change), updatedAt: now },
      });
      return count === 1;
    },

    async existingGameIds(client, gameIds) {
      if (gameIds.length === 0) {
        return [];
      }
      const found = await client.game.findMany({
        where: { id: { in: [...gameIds] }, deletedAt: null },
        select: { id: true },
      });
      return found.map((game) => game.id);
    },

    async replaceGames(transaction, collectionId, gameIds) {
      await transaction.collectionGame.deleteMany({
        where: { collectionId, game: LISTED_GAME },
      });
      if (gameIds.length > 0) {
        await transaction.collectionGame.createMany({
          data: gameIds.map((gameId, index) => ({ collectionId, gameId, sortOrder: index })),
        });
      }
      // Games in the bin keep their link, placed after the saved list in their old order, so a game
      // restored from the bin comes back at the end of the collection (BE-0016).
      const binnedLinks = await transaction.collectionGame.findMany({
        where: { collectionId, game: { deletedAt: { not: null } } },
        orderBy: [{ sortOrder: 'asc' }, { gameId: 'asc' }],
        select: { gameId: true },
      });
      for (const [index, link] of binnedLinks.entries()) {
        await transaction.collectionGame.update({
          where: { collectionId_gameId: { collectionId, gameId: link.gameId } },
          data: { sortOrder: gameIds.length + index },
        });
      }
    },

    async existingImageIds(client, mediaIds) {
      if (mediaIds.length === 0) {
        return [];
      }
      const found = await client.mediaAsset.findMany({
        where: { id: { in: [...mediaIds] }, deletedAt: null, kind: 'IMAGE' },
        select: { id: true },
      });
      return found.map((asset) => asset.id);
    },

    async softDelete(transaction, collectionId, now) {
      await transaction.collection.update({
        where: { id: collectionId },
        data: { deletedAt: now },
      });
    },

    async findPublishedPage(client, window) {
      const [rows, total] = await Promise.all([
        findPublicRows(client, window),
        client.collection.count({ where: PUBLISHED_COLLECTION }),
      ]);
      return { rows: rows.map(toPublicRow), total };
    },

    async findPublishedBySlug(client, slug) {
      const row = await client.collection.findFirst({
        where: { slug, ...PUBLISHED_COLLECTION },
        select: PUBLIC_SELECT,
      });
      return row === null ? null : toPublicRow(row);
    },

    async findPublicGameIds(client, collectionId, window) {
      const links = await client.collectionGame.findMany({
        where: { collectionId, game: PUBLIC_GAME_WHERE },
        orderBy: [{ sortOrder: 'asc' }, { gameId: 'asc' }],
        select: { gameId: true },
        skip: window.skip,
        take: window.take,
      });
      return links.map((link) => link.gameId);
    },
  };
}
