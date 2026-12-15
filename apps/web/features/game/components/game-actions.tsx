import type { JSX } from 'react';

import { FavoriteButton } from '@/features/favorites';

import { RatingButtons } from './rating-buttons';
import { ShareButton } from './share-button';

export type GameActionsProps = {
  slug: string;
  title: string;
};

/**
 * The game page's buttons in the player's action bar, before Restart and Fullscreen: Like, Dislike, the
 * favorite heart and Share (prototype-reference.md section 4, row 3).
 */
export function GameActions({ slug, title }: GameActionsProps): JSX.Element {
  return (
    <>
      <RatingButtons slug={slug} />
      <FavoriteButton slug={slug} />
      <ShareButton title={title} />
    </>
  );
}
