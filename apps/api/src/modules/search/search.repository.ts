/**
 * Search queries (kyp/backend/database-design.md section 12; decision BE-0015). They return ranked game ids
 * only; the games module turns them into tiles. Only public games are ever matched.
 */
import { sql, type DatabaseClient } from '@zappyo/database';

import { PUBLIC_GAME_SQL } from '../../common/catalogue/public-games.js';

/**
 * How close a suggestion's title must be to the typed text (`word_similarity`, 0 to 1). PostgreSQL's
 * default, 0.6, misses one wrong letter in a short word ("pzzle" is 0.5 from "Puzzle"); 0.4 keeps it.
 */
export const SUGGESTION_SIMILARITY = 0.4;

/** After the text match: popularity, then the Popular order (decision BE-0013), then the id. */
const POPULARITY_ORDER = sql`g.popularity_score DESC, g.sort_order ASC, g.published_at DESC, g.id DESC`;

/**
 * One page of public games matching `text` as a web-style search (`websearch_to_tsquery`: words, "quoted
 * phrases", `or`, `-excluded`), best match first, and how many match in all. Text with no searchable word
 * (only stop words or signs) matches nothing.
 */
async function searchPage(
  database: DatabaseClient,
  text: string,
  page: { skip: number; take: number },
): Promise<{ ids: string[]; total: number }> {
  const matches = sql`
    FROM games g, websearch_to_tsquery('english', ${text}) AS query
    WHERE g.search_vector @@ query AND ${PUBLIC_GAME_SQL}`;
  const [rows, counted] = await Promise.all([
    database.$queryRaw<{ id: string }[]>(sql`
      SELECT g.id ${matches}
      ORDER BY ts_rank_cd(g.search_vector, query) DESC, ${POPULARITY_ORDER}
      LIMIT ${page.take} OFFSET ${page.skip}`),
    database.$queryRaw<{ total: bigint }[]>(sql`SELECT count(*) AS total ${matches}`),
  ]);
  return { ids: rows.map((row) => row.id), total: Number(counted[0]?.total ?? 0) };
}

/**
 * Up to `limit` public games whose title has a word close to `text` (trigram word similarity, so a prefix or
 * a typo still matches), closest first. The threshold is set for this transaction only, so the trigram index
 * on `title` serves the match.
 */
async function suggestionIds(
  database: DatabaseClient,
  text: string,
  limit: number,
): Promise<string[]> {
  const [, rows] = await database.$transaction([
    database.$queryRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(SUGGESTION_SIMILARITY)}, true)`,
    database.$queryRaw<{ id: string }[]>(sql`
      SELECT g.id FROM games g
      WHERE ${text} <% g.title AND ${PUBLIC_GAME_SQL}
      ORDER BY word_similarity(${text}, g.title) DESC, ${POPULARITY_ORDER}
      LIMIT ${limit}`),
  ]);
  return rows.map((row) => row.id);
}

export interface SearchRepository {
  searchPage(
    database: DatabaseClient,
    text: string,
    page: { skip: number; take: number },
  ): Promise<{ ids: string[]; total: number }>;
  suggestionIds(database: DatabaseClient, text: string, limit: number): Promise<string[]>;
}

export function createSearchRepository(): SearchRepository {
  return { searchPage, suggestionIds };
}
