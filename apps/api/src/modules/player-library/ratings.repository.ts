/**
 * Database queries for game ratings (decision BE-0022). A vote and the game's `likes_count` /
 * `dislikes_count` change in one transaction, with the voter's row locked, so requests at once never
 * miscount. The counters change with plain SQL, so the game's `updated_at` (the admin panel's stale check)
 * does not move, and never go below zero.
 */
import { runInTransaction, sql, type DatabaseClient, type Transaction } from '@zappyo/database';
import type { RatingValue } from '@zappyo/validation';

/** Who votes: a logged-in player, or an anonymous visitor by the keyed hash of their voter cookie. */
export type Voter = { playerUserId: string } | { visitorHash: string };

export interface VoteCounts {
  likes: number;
  dislikes: number;
}

export interface RatingsRepository {
  /** The voter's vote on the game, or `null`. */
  voteOf(gameId: string, voter: Voter): Promise<RatingValue | null>;
  /** Set or change the voter's vote; both counters follow. */
  setVote(gameId: string, voter: Voter, value: RatingValue): Promise<void>;
  /** Remove the voter's vote, if any; its counter follows. */
  removeVote(gameId: string, voter: Voter): Promise<void>;
  /**
   * Move a visitor's votes to a player: a vote on a game the player has not voted on changes owner; where
   * the player already voted, the player's vote stays and the visitor's is removed (and uncounted).
   */
  mergeVisitorIntoPlayer(visitorHash: string, playerUserId: string): Promise<void>;
  /** Remove every vote of this voter and lower the counters (account deletion). */
  removeAllVotesOf(voter: Voter): Promise<void>;
  countsOf(gameId: string): Promise<VoteCounts>;
}

/** The SQL condition that picks the voter's rows. */
function voterIs(voter: Voter) {
  return 'playerUserId' in voter
    ? sql`player_user_id = ${voter.playerUserId}::uuid`
    : sql`visitor_hash = ${voter.visitorHash}`;
}

function voterColumns(voter: Voter): { playerUserId: string } | { visitorHash: string } {
  return 'playerUserId' in voter
    ? { playerUserId: voter.playerUserId }
    : { visitorHash: voter.visitorHash };
}

function asRatingValue(value: number): RatingValue {
  return value > 0 ? 1 : -1;
}

/** Add `likes` and `dislikes` (either may be negative) to the game's counters. */
async function moveCounters(
  transaction: Transaction,
  gameId: string,
  likes: number,
  dislikes: number,
): Promise<void> {
  if (likes === 0 && dislikes === 0) {
    return;
  }
  await transaction.$executeRaw`
    UPDATE games
    SET likes_count = GREATEST(likes_count + ${likes}, 0),
        dislikes_count = GREATEST(dislikes_count + ${dislikes}, 0)
    WHERE id = ${gameId}::uuid`;
}

/** What a vote adds to the counters (`1` a like, `-1` a dislike). */
function countOf(value: RatingValue): { likes: number; dislikes: number } {
  return value === 1 ? { likes: 1, dislikes: 0 } : { likes: 0, dislikes: 1 };
}

/** The voter's row, locked until the transaction ends. */
async function lockVote(
  transaction: Transaction,
  gameId: string,
  voter: Voter,
): Promise<{ id: string; value: number } | null> {
  const rows = await transaction.$queryRaw<Array<{ id: string; value: number }>>`
    SELECT id, value FROM game_ratings
    WHERE game_id = ${gameId}::uuid AND ${voterIs(voter)}
    FOR UPDATE`;
  return rows[0] ?? null;
}

/**
 * Delete the rows these SQL conditions pick and lower the counters of their games, in one statement.
 */
async function removeVotesWhere(
  database: DatabaseClient | Transaction,
  condition: ReturnType<typeof voterIs>,
): Promise<void> {
  await database.$executeRaw`
    WITH removed AS (
      DELETE FROM game_ratings WHERE ${condition} RETURNING game_id, value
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
}

export function createRatingsRepository(database: DatabaseClient): RatingsRepository {
  return {
    async voteOf(gameId, voter) {
      const row = await database.gameRating.findFirst({
        where: { gameId, ...voterColumns(voter) },
        select: { value: true },
      });
      return row === null ? null : asRatingValue(row.value);
    },

    async setVote(gameId, voter, value) {
      await runInTransaction(database, async (transaction) => {
        // Two passes at most: when another request inserts the same voter's row first, the insert below
        // waits for it and adds nothing, and the second pass finds (and locks) that row.
        for (let pass = 0; pass < 2; pass += 1) {
          const existing = await lockVote(transaction, gameId, voter);
          if (existing !== null) {
            const old = asRatingValue(existing.value);
            if (old !== value) {
              await transaction.gameRating.update({ where: { id: existing.id }, data: { value } });
              const added = countOf(value);
              const removed = countOf(old);
              await moveCounters(
                transaction,
                gameId,
                added.likes - removed.likes,
                added.dislikes - removed.dislikes,
              );
            }
            return;
          }
          const { count } = await transaction.gameRating.createMany({
            data: [{ gameId, value, ...voterColumns(voter) }],
            skipDuplicates: true,
          });
          if (count === 1) {
            const added = countOf(value);
            await moveCounters(transaction, gameId, added.likes, added.dislikes);
            return;
          }
        }
        throw new Error('The vote row could be neither found nor inserted.');
      });
    },

    async removeVote(gameId, voter) {
      await runInTransaction(database, async (transaction) => {
        const existing = await lockVote(transaction, gameId, voter);
        if (existing === null) {
          return;
        }
        await transaction.gameRating.delete({ where: { id: existing.id } });
        const removed = countOf(asRatingValue(existing.value));
        await moveCounters(transaction, gameId, -removed.likes, -removed.dislikes);
      });
    },

    async mergeVisitorIntoPlayer(visitorHash, playerUserId) {
      await runInTransaction(database, async (transaction) => {
        // Votes on games the player has not voted on change owner; the counters already hold them.
        await transaction.$executeRaw`
          UPDATE game_ratings AS visitor_vote
          SET player_user_id = ${playerUserId}::uuid, visitor_hash = NULL, updated_at = now()
          WHERE visitor_vote.visitor_hash = ${visitorHash}
            AND NOT EXISTS (
              SELECT 1 FROM game_ratings AS player_vote
              WHERE player_vote.game_id = visitor_vote.game_id
                AND player_vote.player_user_id = ${playerUserId}::uuid
            )`;
        // What is left are games the player already voted on: the player's vote wins.
        await removeVotesWhere(transaction, voterIs({ visitorHash }));
      });
    },

    async removeAllVotesOf(voter) {
      await removeVotesWhere(database, voterIs(voter));
    },

    async countsOf(gameId) {
      const game = await database.game.findUnique({
        where: { id: gameId },
        select: { likesCount: true, dislikesCount: true },
      });
      return {
        likes: Number(game?.likesCount ?? 0),
        dislikes: Number(game?.dislikesCount ?? 0),
      };
    },
  };
}
