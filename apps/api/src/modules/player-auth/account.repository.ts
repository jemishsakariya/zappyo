/**
 * Database queries for the player's own account (decision BE-0024): saving the name and preferences, and
 * deleting the account. Deletion lowers the game counters the player's favorites and votes added, in the
 * same transaction as the rows, then removes the account; the foreign keys remove the rest (sessions,
 * emailed tokens, play history, saved progress). Counters change with plain SQL so the games' `updated_at`
 * (the admin panel's stale check) does not move.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import type { PlayerPreferences } from '@zappyo/validation';

export interface AccountRow {
  id: string;
  email: string;
  displayName: string;
  emailVerifiedAt: Date | null;
  /** As stored; read it with `playerPreferencesOf`. */
  preferences: unknown;
}

export interface AccountRepository {
  /** Saves the changes. Returns the account, or `null` when it is gone. */
  update(
    playerUserId: string,
    change: { displayName?: string; preferences?: PlayerPreferences },
  ): Promise<AccountRow | null>;
  /** Deletes the account and everything that belongs to it. Returns `false` when it was already gone. */
  delete(playerUserId: string): Promise<boolean>;
}

const ACCOUNT_FIELDS = {
  id: true,
  email: true,
  displayName: true,
  emailVerifiedAt: true,
  preferences: true,
} as const;

export function createAccountRepository(database: DatabaseClient): AccountRepository {
  return {
    async update(playerUserId, change) {
      const where = { id: playerUserId, deletedAt: null };
      const { count } = await database.playerUser.updateMany({ where, data: change });
      if (count === 0) {
        return null;
      }
      return database.playerUser.findFirst({ where, select: ACCOUNT_FIELDS });
    },

    async delete(playerUserId) {
      return runInTransaction(database, async (transaction) => {
        // The lock makes a favorite or a vote sent at the same moment wait, then fail on the missing account,
        // so no counter is raised for a row that is about to go.
        const locked = await transaction.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM player_users WHERE id = ${playerUserId}::uuid FOR UPDATE`;
        if (locked.length === 0) {
          return false;
        }
        await transaction.$executeRaw`
          WITH removed AS (
            DELETE FROM game_favorites WHERE player_user_id = ${playerUserId}::uuid RETURNING game_id
          )
          UPDATE games SET favorites_count = GREATEST(favorites_count - 1, 0)
          WHERE id IN (SELECT game_id FROM removed)`;
        await transaction.$executeRaw`
          WITH removed AS (
            DELETE FROM game_ratings WHERE player_user_id = ${playerUserId}::uuid RETURNING game_id, value
          ),
          per_game AS (
            SELECT game_id,
                   count(*) FILTER (WHERE value = 1) AS likes,
                   count(*) FILTER (WHERE value = -1) AS dislikes
            FROM removed GROUP BY game_id
          )
          UPDATE games
          SET likes_count = GREATEST(likes_count - per_game.likes, 0),
              dislikes_count = GREATEST(dislikes_count - per_game.dislikes, 0)
          FROM per_game
          WHERE games.id = per_game.game_id`;
        await transaction.playerUser.delete({ where: { id: playerUserId } });
        return true;
      });
    },
  };
}
