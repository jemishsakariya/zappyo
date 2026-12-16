/**
 * The database reads behind the public tag resources (decision BE-0014). Only visible tags that are not in
 * the bin, and only the columns the public mapper may show. Within a category the counts are taken live,
 * with the one rule of what is public (common/catalogue/public-games.ts).
 */
import { sql, type DatabaseClient } from '@zappyo/database';
import type { ListPublicTagsQuery } from '@zappyo/validation';

import { PUBLIC_GAME_SQL, VISIBLE_CATALOGUE_WHERE } from '../../common/catalogue/public-games.js';

export interface PublicTagRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  isIndexable: boolean;
  gamesCount: bigint;
}

type TagSort = ListPublicTagsQuery['sort'];
interface Page {
  skip: number;
  take: number;
}

const TAG_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  isIndexable: true,
  gamesCount: true,
} as const;

/** Each order ends with the name and the id, so pages never overlap. */
const ORDER_BY = {
  gamesCount: [{ gamesCount: 'asc' }, { name: 'asc' }, { id: 'asc' }],
  '-gamesCount': [{ gamesCount: 'desc' }, { name: 'asc' }, { id: 'asc' }],
  name: [{ name: 'asc' }, { id: 'asc' }],
  '-name': [{ name: 'desc' }, { id: 'asc' }],
} as const;

const SQL_ORDER_BY = {
  gamesCount: sql`games_count ASC, t.name ASC, t.id ASC`,
  '-gamesCount': sql`games_count DESC, t.name ASC, t.id ASC`,
  name: sql`t.name ASC, t.id ASC`,
  '-name': sql`t.name DESC, t.id ASC`,
} as const;

async function findPage(database: DatabaseClient, sort: TagSort, page: Page) {
  const [rows, total] = await Promise.all([
    database.tag.findMany({
      where: VISIBLE_CATALOGUE_WHERE,
      select: TAG_SELECT,
      orderBy: [...ORDER_BY[sort]],
      skip: page.skip,
      take: page.take,
    }),
    database.tag.count({ where: VISIBLE_CATALOGUE_WHERE }),
  ]);
  return { rows, total };
}

/** The tags of the public games in a visible category, with how many of those games have each. */
async function findPageInCategory(
  database: DatabaseClient,
  categorySlug: string,
  sort: TagSort,
  page: Page,
) {
  const used = sql`
    SELECT t.id, t.slug, t.name, t.description, t.is_indexable, count(DISTINCT g.id) AS games_count
    FROM tags t
    JOIN game_tags gt ON gt.tag_id = t.id
    JOIN games g ON g.id = gt.game_id
    JOIN game_categories gc ON gc.game_id = g.id
    JOIN categories c ON c.id = gc.category_id
    WHERE c.slug = ${categorySlug} AND c.is_visible AND c.deleted_at IS NULL
      AND t.is_visible AND t.deleted_at IS NULL
      AND ${PUBLIC_GAME_SQL}
    GROUP BY t.id`;
  const [rows, totals] = await Promise.all([
    database.$queryRaw<
      Array<Omit<PublicTagRow, 'isIndexable'> & { is_indexable: boolean; games_count: bigint }>
    >(sql`
      SELECT * FROM (${used}) AS t
      ORDER BY ${SQL_ORDER_BY[sort]}
      LIMIT ${page.take} OFFSET ${page.skip}`),
    database.$queryRaw<Array<{ total: bigint }>>(sql`SELECT count(*) AS total FROM (${used}) AS t`),
  ]);
  return {
    rows: rows.map((row): PublicTagRow => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      isIndexable: row.is_indexable,
      gamesCount: row.games_count,
    })),
    total: Number(totals[0]?.total ?? 0),
  };
}

async function findBySlug(database: DatabaseClient, slug: string): Promise<PublicTagRow | null> {
  return database.tag.findFirst({
    where: { slug, ...VISIBLE_CATALOGUE_WHERE },
    select: TAG_SELECT,
  });
}

export interface PublicTagsRepository {
  findPage(
    database: DatabaseClient,
    sort: TagSort,
    page: Page,
  ): Promise<{ rows: PublicTagRow[]; total: number }>;
  findPageInCategory(
    database: DatabaseClient,
    categorySlug: string,
    sort: TagSort,
    page: Page,
  ): Promise<{ rows: PublicTagRow[]; total: number }>;
  /** A visible tag that is not in the bin, or `null`. */
  findBySlug(database: DatabaseClient, slug: string): Promise<PublicTagRow | null>;
}

export function createPublicTagsRepository(): PublicTagsRepository {
  return { findPage, findPageInCategory, findBySlug };
}
