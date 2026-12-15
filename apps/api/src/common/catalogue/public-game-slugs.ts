/**
 * The slugs of the public games in a category or with a tag: their pages name it, so a rename, merge or
 * delete refreshes them too (kyp/backend/caching.md section 6).
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';

import { PUBLIC_GAME_WHERE } from './public-games.js';

export async function publicGameSlugsIn(
  client: DatabaseClient | Transaction,
  where: { categoryIds?: readonly string[]; tagIds?: readonly string[] },
): Promise<string[]> {
  const rows = await client.game.findMany({
    where: {
      ...PUBLIC_GAME_WHERE,
      ...(where.categoryIds === undefined
        ? {}
        : { categories: { some: { categoryId: { in: [...where.categoryIds] } } } }),
      ...(where.tagIds === undefined
        ? {}
        : { tags: { some: { tagId: { in: [...where.tagIds] } } } }),
    },
    select: { slug: true },
  });
  return rows.map((row) => row.slug);
}
