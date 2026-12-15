import type { PublicGameSummary } from '@zappyo/validation';
import type { ReactNode } from 'react';

import { FavoriteMarker } from './favorite-marker';

/**
 * The `markerFor` of a game grid: the favorite heart. Not in the `'use client'` file, so server pages can
 * call it; it returns the client mark.
 */
export function favoriteMarkerFor(game: PublicGameSummary): ReactNode {
  return <FavoriteMarker slug={game.slug} />;
}
