import type { JSX } from 'react';

import { FavoriteButton } from '@/features/favorites';

import { RatingButtons } from './rating-buttons';
import { ShareButton } from './share-button';

export type GameActionsProps = {
  slug: string;
  /** The game's id, which the favorite events name; `null` sends none. */
  gameId: string | null;
  title: string;
  /** Like and Dislike; left out while an admin has switched votes off (`features.ratings`). */
  showRatings?: boolean;
  /** The favorite heart; left out while an admin has switched favorites off (`features.favorites`). */
  showFavorite?: boolean;
};

/**
 * The game page's buttons in the player's action bar, before Restart and Fullscreen: Like, Dislike, the
 * favorite heart and Share (prototype-reference.md section 4, row 3). A feature an admin switched off
 * (decision 0030 section 7) has no button.
 */
export function GameActions({
  slug,
  gameId,
  title,
  showRatings = true,
  showFavorite = true,
}: GameActionsProps): JSX.Element {
  return (
    <>
      {showRatings ? <RatingButtons slug={slug} /> : null}
      {showFavorite ? <FavoriteButton slug={slug} gameId={gameId} /> : null}
      <ShareButton title={title} />
    </>
  );
}
