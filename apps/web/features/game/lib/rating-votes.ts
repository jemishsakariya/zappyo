import type { GameRating, RatingSummary, RatingValue } from '@zappyo/validation';

/*
 * What the vote buttons show the moment the visitor clicks, before the API answers (an optimistic
 * update). The API's answer then replaces it, and an error puts the earlier state back.
 */

/** The vote a click on `value` leads to: the same button again takes the vote back. */
export function nextVote(current: RatingValue | null, clicked: RatingValue): RatingValue | null {
  return current === clicked ? null : clicked;
}

function percentOf(likes: number, dislikes: number): number {
  const total = likes + dislikes;
  return total === 0 ? 0 : Math.round((likes / total) * 100);
}

/** The summary with one voter's vote changed from `before` to `after`. */
function moveVote(
  summary: RatingSummary,
  before: RatingValue | null,
  after: RatingValue | null,
): RatingSummary {
  const likes = summary.likes - (before === 1 ? 1 : 0) + (after === 1 ? 1 : 0);
  const dislikes = summary.dislikes - (before === -1 ? 1 : 0) + (after === -1 ? 1 : 0);
  return { likes, dislikes, likePercent: percentOf(likes, dislikes) };
}

/**
 * The rating as it will be once the vote is saved. A summary the API keeps back (fewer votes than the
 * minimum) stays back: the counts below it are not known here.
 */
export function withVote(rating: GameRating, after: RatingValue | null): GameRating {
  return {
    myVote: after,
    summary: rating.summary === null ? null : moveVote(rating.summary, rating.myVote, after),
  };
}
