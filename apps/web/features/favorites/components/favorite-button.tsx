'use client';

import { Heart } from 'lucide-react';
import type { JSX } from 'react';

import { IconButton, cn } from '@zappyo/ui';

import { trackEvent } from '@/features/analytics';

import { useFavorites } from '../hooks/use-favorites';

export type FavoriteButtonProps = {
  /** The game this button saves or removes. */
  slug: string;
  /** The game's id, which `favorite_added` and `favorite_removed` name; without it none is sent. */
  gameId?: string | null;
};

function labelOf(isSaved: boolean, isFull: boolean): string {
  if (isSaved) {
    return 'Remove from favorites';
  }
  return isFull ? 'Favorites are full: remove a game first' : 'Add to favorites';
}

/**
 * The heart in the player's action bar that adds or removes the game from the visitor's favorites. It is
 * disabled until the page has read the device, so it never shows a wrong state. Each change is counted
 * (`favorite_added`, `favorite_removed`, P7-FE-04) from here, the only place a visitor changes a favorite.
 */
export function FavoriteButton({ slug, gameId = null }: FavoriteButtonProps): JSX.Element {
  const { slugs, isFavorite, isFull, toggle } = useFavorites();
  const isSaved = isFavorite(slug);

  return (
    <IconButton
      size="action"
      aria-label={labelOf(isSaved, isFull)}
      aria-pressed={isSaved}
      disabled={slugs === null || (isFull && !isSaved)}
      onClick={() => {
        toggle(slug);
        if (gameId !== null) {
          trackEvent(isSaved ? 'favorite_removed' : 'favorite_added', { gameId });
        }
      }}
    >
      <Heart aria-hidden="true" className={cn(isSaved && 'fill-current text-acc')} />
    </IconButton>
  );
}
