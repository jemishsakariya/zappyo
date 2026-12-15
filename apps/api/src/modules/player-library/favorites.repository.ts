/**
 * Database queries for favorites. The counter `games.favorites_count` changes in the same statement as the
 * rows, so it stays right when requests run at once; it is changed with plain SQL so the game's
 * `updated_at` (the admin panel's stale check) does not move.
 */
import type { DatabaseClient } from '@zappyo/database';
import { FAVORITES_MAX } from '@zappyo/validation';

import { PUBLIC_GAME_SQL } from '../../common/catalogue/public-games.js';
import type { PageWindow } from '../../common/http/paginate.js';

export interface FavoritesRepository {
  /** Add these games; ones already there are skipped. Returns how many were added. */
  add(playerUserId: string, gameIds: readonly string[], now: Date): Promise<number>;
  /** Returns `true` when the game was a favorite. */
  remove(playerUserId: string, gameId: string): Promise<boolean>;
  countOf(playerUserId: string): Promise<number>;
  /** Which of these games the player already keeps. */
  keptOf(playerUserId: string, gameIds: readonly string[]): Promise<string[]>;
  /** The player's favorite public games, newest first. */
  listPublicIds(
    playerUserId: string,
    window: PageWindow,
  ): Promise<{ ids: string[]; total: number }>;
  /** The slugs of all the player's favorite public games, newest first. */
  listPublicSlugs(playerUserId: string): Promise<string[]>;
}

export function createFavoritesRepository(database: DatabaseClient): FavoritesRepository {
  return {
    async add(playerUserId, gameIds, now) {
      if (gameIds.length === 0) {
        return 0;
      }
      const rows = await database.$queryRaw<Array<{ id: string }>>`
        WITH added AS (
          INSERT INTO game_favorites (player_user_id, game_id, created_at)
          SELECT ${playerUserId}::uuid, game_id, ${now}
          FROM unnest(${[...gameIds]}::uuid[]) AS game_id
          ON CONFLICT DO NOTHING
          RETURNING game_id
        )
        UPDATE games SET favorites_count = favorites_count + 1
        WHERE id IN (SELECT game_id FROM added)
        RETURNING id`;
      return rows.length;
    },

    async remove(playerUserId, gameId) {
      const rows = await database.$queryRaw<Array<{ id: string }>>`
        WITH removed AS (
          DELETE FROM game_favorites
          WHERE player_user_id = ${playerUserId}::uuid AND game_id = ${gameId}::uuid
          RETURNING game_id
        )
        UPDATE games SET favorites_count = GREATEST(favorites_count - 1, 0)
        WHERE id IN (SELECT game_id FROM removed)
        RETURNING id`;
      return rows.length === 1;
    },

    async countOf(playerUserId) {
      return database.gameFavorite.count({ where: { playerUserId } });
    },

    async keptOf(playerUserId, gameIds) {
      if (gameIds.length === 0) {
        return [];
      }
      const rows = await database.gameFavorite.findMany({
        where: { playerUserId, gameId: { in: [...gameIds] } },
        select: { gameId: true },
      });
      return rows.map((row) => row.gameId);
    },

    async listPublicIds(playerUserId, window) {
      const [rows, totals] = await Promise.all([
        database.$queryRaw<Array<{ id: string }>>`
          SELECT g.id FROM game_favorites f JOIN games g ON g.id = f.game_id
          WHERE f.player_user_id = ${playerUserId}::uuid AND ${PUBLIC_GAME_SQL}
          ORDER BY f.created_at DESC, g.id DESC
          OFFSET ${window.skip} LIMIT ${window.take}`,
        database.$queryRaw<Array<{ total: bigint }>>`
          SELECT count(*) AS total FROM game_favorites f JOIN games g ON g.id = f.game_id
          WHERE f.player_user_id = ${playerUserId}::uuid AND ${PUBLIC_GAME_SQL}`,
      ]);
      return { ids: rows.map((row) => row.id), total: Number(totals[0]?.total ?? 0) };
    },

    async listPublicSlugs(playerUserId) {
      const rows = await database.$queryRaw<Array<{ slug: string }>>`
        SELECT g.slug FROM game_favorites f JOIN games g ON g.id = f.game_id
        WHERE f.player_user_id = ${playerUserId}::uuid AND ${PUBLIC_GAME_SQL}
        ORDER BY f.created_at DESC, g.id DESC
        LIMIT ${FAVORITES_MAX}`;
      return rows.map((row) => row.slug);
    },
  };
}
