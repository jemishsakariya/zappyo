/**
 * Database queries for homepage sections (decision BE-0017). Methods that change data take the caller's
 * transaction. The public reads are batched by kind, not by section, so building the homepage takes the
 * same handful of queries however many sections and games it has.
 */
import { sql, type DatabaseClient, type Transaction } from '@zappyo/database';
import type { GameStatus, HomepageSectionType } from '@zappyo/validation';

import {
  PUBLIC_GAME_SQL,
  PUBLIC_GAME_WHERE,
  type GameWhere,
} from '../../common/catalogue/public-games.js';
import type { JsonObject } from '../../common/audit/index.js';
import type { MediaAssetUrlFields } from '../../common/media/media-urls.js';
import { PUBLIC_GAME_ORDERS } from '../games/games.public-repository.js';

export type Database = DatabaseClient | Transaction;

/** A game in a hand-picked list: not in the bin. */
const LISTED_GAME = { deletedAt: null } as const;

const ASSET_URL_SELECT = {
  id: true,
  kind: true,
  status: true,
  width: true,
  height: true,
  altText: true,
  variants: true,
} as const;

const SECTION_SELECT = {
  id: true,
  key: true,
  title: true,
  type: true,
  settings: true,
  isVisible: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface HomepageSectionRow {
  id: string;
  key: string;
  title: string;
  type: HomepageSectionType;
  settings: unknown;
  isVisible: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

/** One hand-picked game, as the admin editor lists it. */
export interface SectionGameRow {
  id: string;
  slug: string;
  title: string;
  status: GameStatus;
  isVisibleToPlayers: boolean;
  thumbnail: MediaAssetUrlFields | null;
}

export interface SectionFields {
  key: string;
  title: string;
  type: HomepageSectionType;
  settings: JsonObject;
  isVisible: boolean;
}

/** A partial change; a field left out (or `undefined`) keeps its value. */
export type SectionChange = {
  [Field in Exclude<keyof SectionFields, 'key'>]?: SectionFields[Field] | undefined;
};

/** The automatic game orders the homepage uses (BE-0017). */
export type HomepageGameOrder = 'featured' | 'trending' | 'new' | 'mostPlayed' | 'rated';

const AUTOMATIC_ORDER_BY = {
  featured: PUBLIC_GAME_ORDERS.popular,
  trending: PUBLIC_GAME_ORDERS.trending,
  new: PUBLIC_GAME_ORDERS.new,
  mostPlayed: [{ playsCount: 'desc' }, ...PUBLIC_GAME_ORDERS.popular],
  rated: PUBLIC_GAME_ORDERS.rated,
} as const;

/** A published collection's games for a homepage section, in the collection's order. */
export interface CollectionGamesRow {
  collectionId: string;
  slug: string;
  title: string;
  gameIds: string[];
}

export interface HomepageRepository {
  /** Every section in homepage order. */
  list(client: Database): Promise<HomepageSectionRow[]>;
  /** The visible sections in homepage order. */
  listVisible(client: Database): Promise<HomepageSectionRow[]>;
  findById(client: Database, sectionId: string): Promise<HomepageSectionRow | null>;
  /** The hand-picked games of these sections, in order, games in the bin left out. */
  findGames(
    client: Database,
    sectionIds: readonly string[],
  ): Promise<Map<string, SectionGameRow[]>>;
  /** The hand-picked game ids of these sections, in order, games in the bin left out. */
  findGameIds(client: Database, sectionIds: readonly string[]): Promise<Map<string, string[]>>;
  nextSortOrder(client: Database): Promise<number>;
  create(
    transaction: Transaction,
    fields: SectionFields,
    sortOrder: number,
  ): Promise<{ id: string }>;
  /** Saves a change only if the row still has `readUpdatedAt`; `false` when it changed in between. */
  update(
    transaction: Transaction,
    sectionId: string,
    change: SectionChange,
    readUpdatedAt: Date,
    now: Date,
  ): Promise<boolean>;
  setOrder(transaction: Transaction, sectionIds: readonly string[]): Promise<void>;
  replaceGames(
    transaction: Transaction,
    sectionId: string,
    gameIds: readonly string[],
  ): Promise<void>;
  remove(transaction: Transaction, sectionId: string): Promise<void>;
  existingGameIds(client: Database, gameIds: readonly string[]): Promise<string[]>;
  categoryExists(client: Database, categoryId: string): Promise<boolean>;
  collectionExists(client: Database, collectionId: string): Promise<boolean>;
  keyExists(client: Database, key: string): Promise<boolean>;

  // ── Public reads ──
  /** The first `limit` public game ids in an automatic order. */
  topGameIds(client: DatabaseClient, order: HomepageGameOrder, limit: number): Promise<string[]>;
  /** For each category, its first `limit` public games in the Popular order (any of a game's categories). */
  categoryGameIds(
    client: DatabaseClient,
    categoryIds: readonly string[],
    limit: number,
  ): Promise<Map<string, string[]>>;
  /** For each published collection, its first `limit` public games in its order. */
  collectionGames(
    client: DatabaseClient,
    collectionIds: readonly string[],
    limit: number,
  ): Promise<Map<string, CollectionGamesRow>>;
  /** The first ready Featured image of each of these games. */
  featuredImages(
    client: DatabaseClient,
    gameIds: readonly string[],
  ): Promise<Map<string, { status: string; variants: unknown }>>;
}

export function createHomepageRepository(): HomepageRepository {
  async function findGames(client: Database, sectionIds: readonly string[]) {
    const result = new Map<string, SectionGameRow[]>(sectionIds.map((id) => [id, []]));
    if (sectionIds.length === 0) {
      return result;
    }
    const links = await client.homepageSectionGame.findMany({
      where: { sectionId: { in: [...sectionIds] }, game: LISTED_GAME },
      orderBy: [{ sortOrder: 'asc' }, { gameId: 'asc' }],
      select: {
        sectionId: true,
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
    const ids = [...new Set(links.map((link) => link.game.id))];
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
    for (const { sectionId, game } of links) {
      result.get(sectionId)?.push({
        id: game.id,
        slug: game.slug,
        title: game.title,
        status: game.status,
        isVisibleToPlayers: visible.has(game.id),
        thumbnail: game.media[0]?.mediaAsset ?? null,
      });
    }
    return result;
  }

  return {
    async list(client) {
      return client.homepageSection.findMany({
        select: SECTION_SELECT,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
    },

    async listVisible(client) {
      return client.homepageSection.findMany({
        where: { isVisible: true },
        select: SECTION_SELECT,
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      });
    },

    async findById(client, sectionId) {
      return client.homepageSection.findUnique({
        where: { id: sectionId },
        select: SECTION_SELECT,
      });
    },

    findGames,

    async findGameIds(client, sectionIds) {
      const result = new Map<string, string[]>(sectionIds.map((id) => [id, []]));
      if (sectionIds.length === 0) {
        return result;
      }
      const links = await client.homepageSectionGame.findMany({
        where: { sectionId: { in: [...sectionIds] }, game: LISTED_GAME },
        orderBy: [{ sortOrder: 'asc' }, { gameId: 'asc' }],
        select: { sectionId: true, gameId: true },
      });
      for (const link of links) {
        result.get(link.sectionId)?.push(link.gameId);
      }
      return result;
    },

    async nextSortOrder(client) {
      const last = await client.homepageSection.aggregate({ _max: { sortOrder: true } });
      return (last._max.sortOrder ?? -1) + 1;
    },

    async create(transaction, fields, sortOrder) {
      return transaction.homepageSection.create({
        data: { ...fields, settings: fields.settings, sortOrder },
        select: { id: true },
      });
    },

    async update(transaction, sectionId, change, readUpdatedAt, now) {
      const { count } = await transaction.homepageSection.updateMany({
        where: { id: sectionId, updatedAt: readUpdatedAt },
        data: {
          ...(change.title === undefined ? {} : { title: change.title }),
          ...(change.type === undefined ? {} : { type: change.type }),
          ...(change.settings === undefined ? {} : { settings: change.settings }),
          ...(change.isVisible === undefined ? {} : { isVisible: change.isVisible }),
          updatedAt: now,
        },
      });
      return count === 1;
    },

    async setOrder(transaction, sectionIds) {
      for (const [index, id] of sectionIds.entries()) {
        await transaction.homepageSection.update({ where: { id }, data: { sortOrder: index } });
      }
    },

    async replaceGames(transaction, sectionId, gameIds) {
      await transaction.homepageSectionGame.deleteMany({ where: { sectionId, game: LISTED_GAME } });
      if (gameIds.length > 0) {
        await transaction.homepageSectionGame.createMany({
          data: gameIds.map((gameId, index) => ({ sectionId, gameId, sortOrder: index })),
        });
      }
      // Games in the bin keep their link, after the saved list in their old order (as in collections,
      // BE-0016), so a game restored from the bin comes back at the end.
      const binned = await transaction.homepageSectionGame.findMany({
        where: { sectionId, game: { deletedAt: { not: null } } },
        orderBy: [{ sortOrder: 'asc' }, { gameId: 'asc' }],
        select: { gameId: true },
      });
      for (const [index, link] of binned.entries()) {
        await transaction.homepageSectionGame.update({
          where: { sectionId_gameId: { sectionId, gameId: link.gameId } },
          data: { sortOrder: gameIds.length + index },
        });
      }
    },

    async remove(transaction, sectionId) {
      await transaction.homepageSection.delete({ where: { id: sectionId } });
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

    async categoryExists(client, categoryId) {
      return (await client.category.count({ where: { id: categoryId, deletedAt: null } })) === 1;
    },

    async collectionExists(client, collectionId) {
      return (
        (await client.collection.count({ where: { id: collectionId, deletedAt: null } })) === 1
      );
    },

    async keyExists(client, key) {
      return (await client.homepageSection.count({ where: { key } })) > 0;
    },

    async topGameIds(client, order, limit) {
      const rows = await client.game.findMany({
        where:
          order === 'featured'
            ? { AND: [PUBLIC_GAME_WHERE, { isFeatured: true }] }
            : PUBLIC_GAME_WHERE,
        select: { id: true },
        orderBy: [...AUTOMATIC_ORDER_BY[order]],
        take: limit,
      });
      return rows.map((row) => row.id);
    },

    async categoryGameIds(client, categoryIds, limit) {
      const result = new Map<string, string[]>(categoryIds.map((id) => [id, []]));
      if (categoryIds.length === 0) {
        return result;
      }
      // One query for every category section: number each category's public games in the Popular order
      // (`PUBLIC_GAME_ORDERS.popular`: the popularity score, then the manual order; BE-0013, P7-BE-06) and
      // keep the first `limit` of each.
      const rows = await client.$queryRaw<{ category_id: string; game_id: string }[]>(sql`
        SELECT category_id, game_id FROM (
          SELECT gc.category_id, g.id AS game_id,
            row_number() OVER (
              PARTITION BY gc.category_id
              ORDER BY g.popularity_score DESC, g.sort_order ASC, g.published_at DESC, g.id DESC
            ) AS position
          FROM game_categories gc
          JOIN games g ON g.id = gc.game_id
          WHERE gc.category_id = ANY(${[...categoryIds]}::uuid[]) AND ${PUBLIC_GAME_SQL}
        ) ranked
        WHERE position <= ${limit}
        ORDER BY category_id, position`);
      for (const row of rows) {
        result.get(row.category_id)?.push(row.game_id);
      }
      return result;
    },

    async collectionGames(client, collectionIds, limit) {
      const result = new Map<string, CollectionGamesRow>();
      if (collectionIds.length === 0) {
        return result;
      }
      // One query for every collection section: published collections only (BE-0016), and in each the
      // first `limit` public games in the collection's order. A collection with none still gives one row.
      const rows = await client.$queryRaw<
        { collection_id: string; slug: string; title: string; game_id: string | null }[]
      >(sql`
        SELECT c.id AS collection_id, c.slug, c.title, ranked.game_id
        FROM collections c
        LEFT JOIN LATERAL (
          SELECT cg.game_id
          FROM collection_games cg
          JOIN games g ON g.id = cg.game_id
          WHERE cg.collection_id = c.id AND ${PUBLIC_GAME_SQL}
          ORDER BY cg.sort_order ASC, cg.game_id ASC
          LIMIT ${limit}
        ) ranked ON true
        WHERE c.id = ANY(${[...collectionIds]}::uuid[])
          AND c.status = 'PUBLISHED' AND c.deleted_at IS NULL AND c.published_at IS NOT NULL`);
      for (const row of rows) {
        const entry = result.get(row.collection_id) ?? {
          collectionId: row.collection_id,
          slug: row.slug,
          title: row.title,
          gameIds: [],
        };
        if (row.game_id !== null) {
          entry.gameIds.push(row.game_id);
        }
        result.set(row.collection_id, entry);
      }
      return result;
    },

    async featuredImages(client, gameIds) {
      const result = new Map<string, { status: string; variants: unknown }>();
      if (gameIds.length === 0) {
        return result;
      }
      const links = await client.gameMedia.findMany({
        where: { gameId: { in: [...gameIds] }, role: 'FEATURED', mediaAsset: { status: 'READY' } },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { gameId: true, mediaAsset: { select: { status: true, variants: true } } },
      });
      for (const link of links) {
        if (!result.has(link.gameId)) {
          result.set(link.gameId, link.mediaAsset);
        }
      }
      return result;
    },
  };
}
