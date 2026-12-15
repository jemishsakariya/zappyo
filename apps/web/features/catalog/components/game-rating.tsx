import type { RatingSummary } from '@zappyo/validation';
import { ThumbsUp } from 'lucide-react';
import type { JSX } from 'react';

export type GameRatingProps = {
  rating: RatingSummary | null;
};

/**
 * The share of likes, "92%" after a thumbs-up, from real votes only: nothing when the API gives no rating
 * (fewer votes than the minimum, decision BE-0022).
 */
export function GameRating({ rating }: GameRatingProps): JSX.Element | null {
  if (rating === null) {
    return null;
  }
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 text-meta text-mute"
      aria-label={`${String(rating.likePercent)}% liked`}
    >
      <ThumbsUp aria-hidden="true" className="size-3.5" />
      {rating.likePercent}%
    </span>
  );
}
