/**
 * Database queries shared by the player's library: which public games some slugs name.
 */
import type { DatabaseClient } from '@zappyo/database';

import { PUBLIC_GAME_WHERE } from '../../common/catalogue/public-games.js';

export interface LibraryGamesRepository {
  /** The ids of the public games among these slugs, by slug. Unknown and hidden games are left out. */
  findPublicGameIds(slugs: readonly string[]): Promise<Map<string, string>>;
}

export function createLibraryGamesRepository(database: DatabaseClient): LibraryGamesRepository {
  return {
    async findPublicGameIds(slugs) {
      if (slugs.length === 0) {
        return new Map();
      }
      const rows = await database.game.findMany({
        where: { AND: [PUBLIC_GAME_WHERE, { slug: { in: [...new Set(slugs)] } }] },
        select: { id: true, slug: true },
      });
      return new Map(rows.map((row) => [row.slug, row.id]));
    },
  };
}
