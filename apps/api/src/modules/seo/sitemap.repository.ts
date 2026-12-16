/**
 * Database reads for the sitemap (P4-BE-04): for each type, how many items are listed with their latest
 * change, and one page of them. Only items the public sees **and** that may be indexed are listed
 * (kyp/frontend/seo.md section 5):
 *
 * - games: the public game rule (`PUBLIC_GAME_SQL`) and `is_indexable`, newest first, with the thumbnail;
 * - categories and tags: visible, `is_indexable`, and at least the settings' minimum of games;
 * - collections, pages and posts: published, not in the bin, `is_indexable`;
 * - blog categories (in the `static` sitemap): those with a published post.
 *
 * The games query is SQL, so a test can check its plan uses the `(status, published_at)` index.
 */
import { sql, type DatabaseClient, type Sql } from '@zappyo/database';

import { PUBLIC_GAME_SQL, VISIBLE_CATALOGUE_WHERE } from '../../common/catalogue/public-games.js';
import type { PageWindow } from '../../common/http/paginate.js';

/** How many items a type lists, and the latest change among them. */
export interface SitemapTotals {
  count: number;
  lastModified: Date | null;
}

export interface SitemapRow {
  slug: string;
  updatedAt: Date;
}

export interface SitemapGameRow extends SitemapRow {
  /** The thumbnail's variants, when it has a ready one. */
  thumbnailVariants: unknown;
}

/** The minimum games a category or tag needs to be indexed (the `seo` settings). */
export interface CatalogueMinimums {
  categoryMinGamesToIndex: number;
  tagMinGamesToIndex: number;
}

const LISTED_GAMES: Sql = sql`FROM games g WHERE ${PUBLIC_GAME_SQL} AND g.is_indexable`;

/** One page of listed games, newest first. Exported for the test that checks its plan. */
export function gamesPageSql({ skip, take }: PageWindow): Sql {
  return sql`
    SELECT g.slug, g.updated_at,
      (SELECT ma.variants FROM game_media gm
        JOIN media_assets ma ON ma.id = gm.media_asset_id
        WHERE gm.game_id = g.id AND gm.role = 'THUMBNAIL' AND ma.status = 'READY'
        LIMIT 1) AS thumbnail_variants
    ${LISTED_GAMES}
    ORDER BY g.published_at DESC, g.id DESC
    LIMIT ${take} OFFSET ${skip}`;
}

const PUBLISHED_CONTENT = { status: 'PUBLISHED', deletedAt: null, isIndexable: true } as const;
const SLUG_AND_CHANGE = { slug: true, updatedAt: true } as const;

function totalsOf(count: number, latest: Date | null | undefined): SitemapTotals {
  return { count, lastModified: latest ?? null };
}

function categoryWhere(minimums: CatalogueMinimums) {
  return {
    ...VISIBLE_CATALOGUE_WHERE,
    isIndexable: true,
    gamesCount: { gte: BigInt(minimums.categoryMinGamesToIndex) },
  };
}

function tagWhere(minimums: CatalogueMinimums) {
  return {
    ...VISIBLE_CATALOGUE_WHERE,
    isIndexable: true,
    gamesCount: { gte: BigInt(minimums.tagMinGamesToIndex) },
  };
}

const BLOG_CATEGORY_WHERE = {
  posts: { some: { status: 'PUBLISHED', deletedAt: null } },
} as const;

export const sitemapRepository = {
  async gameTotals(database: DatabaseClient): Promise<SitemapTotals> {
    const [row] = await database.$queryRaw<Array<{ count: bigint; latest: Date | null }>>(
      sql`SELECT count(*) AS count, max(g.updated_at) AS latest ${LISTED_GAMES}`,
    );
    return totalsOf(Number(row?.count ?? 0), row?.latest);
  },

  async gamesPage(database: DatabaseClient, window: PageWindow): Promise<SitemapGameRow[]> {
    const rows = await database.$queryRaw<
      Array<{ slug: string; updated_at: Date; thumbnail_variants: unknown }>
    >(gamesPageSql(window));
    return rows.map((row) => ({
      slug: row.slug,
      updatedAt: row.updated_at,
      thumbnailVariants: row.thumbnail_variants,
    }));
  },

  async categoryTotals(
    database: DatabaseClient,
    minimums: CatalogueMinimums,
  ): Promise<SitemapTotals> {
    const where = categoryWhere(minimums);
    const [count, latest] = await Promise.all([
      database.category.count({ where }),
      database.category.aggregate({ where, _max: { updatedAt: true } }),
    ]);
    return totalsOf(count, latest._max.updatedAt);
  },

  async categoriesPage(
    database: DatabaseClient,
    minimums: CatalogueMinimums,
    { skip, take }: PageWindow,
  ): Promise<SitemapRow[]> {
    return database.category.findMany({
      where: categoryWhere(minimums),
      select: SLUG_AND_CHANGE,
      orderBy: [{ slug: 'asc' }, { id: 'asc' }],
      skip,
      take,
    });
  },

  async tagTotals(database: DatabaseClient, minimums: CatalogueMinimums): Promise<SitemapTotals> {
    const where = tagWhere(minimums);
    const [count, latest] = await Promise.all([
      database.tag.count({ where }),
      database.tag.aggregate({ where, _max: { updatedAt: true } }),
    ]);
    return totalsOf(count, latest._max.updatedAt);
  },

  async tagsPage(
    database: DatabaseClient,
    minimums: CatalogueMinimums,
    { skip, take }: PageWindow,
  ): Promise<SitemapRow[]> {
    return database.tag.findMany({
      where: tagWhere(minimums),
      select: SLUG_AND_CHANGE,
      orderBy: [{ slug: 'asc' }, { id: 'asc' }],
      skip,
      take,
    });
  },

  async collectionTotals(database: DatabaseClient): Promise<SitemapTotals> {
    const [count, latest] = await Promise.all([
      database.collection.count({ where: PUBLISHED_CONTENT }),
      database.collection.aggregate({ where: PUBLISHED_CONTENT, _max: { updatedAt: true } }),
    ]);
    return totalsOf(count, latest._max.updatedAt);
  },

  async collectionsPage(
    database: DatabaseClient,
    { skip, take }: PageWindow,
  ): Promise<SitemapRow[]> {
    return database.collection.findMany({
      where: PUBLISHED_CONTENT,
      select: SLUG_AND_CHANGE,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      skip,
      take,
    });
  },

  async pageTotals(database: DatabaseClient): Promise<SitemapTotals> {
    const [count, latest] = await Promise.all([
      database.contentPage.count({ where: PUBLISHED_CONTENT }),
      database.contentPage.aggregate({ where: PUBLISHED_CONTENT, _max: { updatedAt: true } }),
    ]);
    return totalsOf(count, latest._max.updatedAt);
  },

  async pagesPage(database: DatabaseClient, { skip, take }: PageWindow): Promise<SitemapRow[]> {
    return database.contentPage.findMany({
      where: PUBLISHED_CONTENT,
      select: SLUG_AND_CHANGE,
      orderBy: [{ slug: 'asc' }, { id: 'asc' }],
      skip,
      take,
    });
  },

  async postTotals(database: DatabaseClient): Promise<SitemapTotals> {
    const [count, latest] = await Promise.all([
      database.blogPost.count({ where: PUBLISHED_CONTENT }),
      database.blogPost.aggregate({ where: PUBLISHED_CONTENT, _max: { updatedAt: true } }),
    ]);
    return totalsOf(count, latest._max.updatedAt);
  },

  async postsPage(database: DatabaseClient, { skip, take }: PageWindow): Promise<SitemapRow[]> {
    return database.blogPost.findMany({
      where: PUBLISHED_CONTENT,
      select: SLUG_AND_CHANGE,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      skip,
      take,
    });
  },

  /** Blog categories with a published post; a short list, read whole. */
  async blogCategories(database: DatabaseClient): Promise<SitemapRow[]> {
    return database.blogCategory.findMany({
      where: BLOG_CATEGORY_WHERE,
      select: SLUG_AND_CHANGE,
      orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
    });
  },
};
