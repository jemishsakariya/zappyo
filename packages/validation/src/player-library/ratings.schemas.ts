/**
 * Contracts of game ratings, `/v1/games/{slug}/rating` (kyp/backend/api-design.md, games; decision BE-0022):
 * one like or dislike per voter per game, from a logged-in player or an anonymous visitor. The rating summary
 * is also part of every game tile and game page.
 */
import { z } from 'zod';

/** A vote: `1` likes the game, `-1` dislikes it. */
export const RatingValueSchema = z.union([z.literal(1), z.literal(-1)]);

/** `PUT /v1/games/{slug}/rating`: set or change the voter's vote. */
export const SetRatingBodySchema = z.strictObject({ value: RatingValueSchema });

/**
 * What the public sees of a game's votes, or `null` while it has fewer than the minimum number of votes
 * (settings group `player`, `ratingMinimumVotes`).
 */
export const RatingSummarySchema = z.object({
  likes: z.number().int().min(0),
  dislikes: z.number().int().min(0),
  /** Likes out of all votes, rounded to a whole percent. */
  likePercent: z.number().int().min(0).max(100),
});

/** The answer to every rating route: the voter's own vote and the game's summary. */
export const GameRatingSchema = z.object({
  /** This voter's vote, or `null` when they have not voted. */
  myVote: RatingValueSchema.nullable(),
  summary: RatingSummarySchema.nullable(),
});

/** The summary of these counts, or `null` below the minimum number of votes. */
export function ratingSummaryOf(
  likes: number,
  dislikes: number,
  minimumVotes: number,
): RatingSummary | null {
  const total = likes + dislikes;
  if (total === 0 || total < minimumVotes) {
    return null;
  }
  return { likes, dislikes, likePercent: Math.round((likes / total) * 100) };
}

export type RatingValue = z.infer<typeof RatingValueSchema>;
export type SetRatingBody = z.infer<typeof SetRatingBodySchema>;
export type RatingSummary = z.infer<typeof RatingSummarySchema>;
export type GameRating = z.infer<typeof GameRatingSchema>;
