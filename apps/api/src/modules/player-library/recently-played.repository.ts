/**
 * Database queries for recently played (`game_play_history`): one row per player and game, with the last
 * time it was played.
 */
import type { DatabaseClient } from '@zappyo/database';

import { PUBLIC_GAME_SQL } from '../../common/catalogue/public-games.js';

export interface RecentlyPlayedRepository {
  /**
   * Record plays: a new game gets a row; a known game moves to the later of its time and the new one. Then
   * only the player's `keep` newest rows stay.
   */
  merge(
    playerUserId: string,
    plays: ReadonlyArray<{ gameId: string; playedAt: Date }>,
    keep: number,
  ): Promise<void>;
  /** The player's public games, newest play first. */
  listPublic(
    playerUserId: string,
    limit: number,
  ): Promise<Array<{ gameId: string; playedAt: Date }>>;
}

export function createRecentlyPlayedRepository(database: DatabaseClient): RecentlyPlayedRepository {
  return {
    async merge(playerUserId, plays, keep) {
      if (plays.length === 0) {
        return;
      }
      await database.$transaction([
        database.$executeRaw`
          INSERT INTO game_play_history (player_user_id, game_id, last_played_at)
          SELECT ${playerUserId}::uuid, play.game_id, play.played_at
          FROM unnest(${plays.map((play) => play.gameId)}::uuid[],
                      ${plays.map((play) => play.playedAt)}::timestamptz[]) AS play(game_id, played_at)
          ON CONFLICT (player_user_id, game_id) DO UPDATE
          SET last_played_at = GREATEST(game_play_history.last_played_at, EXCLUDED.last_played_at)`,
        database.$executeRaw`
          DELETE FROM game_play_history
          WHERE player_user_id = ${playerUserId}::uuid AND game_id NOT IN (
            SELECT game_id FROM game_play_history
            WHERE player_user_id = ${playerUserId}::uuid
            ORDER BY last_played_at DESC, game_id DESC
            LIMIT ${keep}
          )`,
      ]);
    },

    async listPublic(playerUserId, limit) {
      const rows = await database.$queryRaw<Array<{ id: string; last_played_at: Date }>>`
        SELECT g.id, h.last_played_at FROM game_play_history h JOIN games g ON g.id = h.game_id
        WHERE h.player_user_id = ${playerUserId}::uuid AND ${PUBLIC_GAME_SQL}
        ORDER BY h.last_played_at DESC, g.id DESC
        LIMIT ${limit}`;
      return rows.map((row) => ({ gameId: row.id, playedAt: row.last_played_at }));
    },
  };
}
