'use client';

import type { JSX } from 'react';

import { useFavorites } from '../hooks/use-favorites';

/**
 * The number beside the header's heart. The server cannot know it, so its space is reserved (two digits)
 * and it stays empty until the page has read the device, and while there are no favorites.
 */
export function FavoritesCount(): JSX.Element {
  const { slugs } = useFavorites();
  const count = slugs?.length ?? 0;
  return (
    <span data-testid="favorites-count" className="min-w-[2ch] tabular-nums">
      {count === 0 ? null : (
        <>
          {count}
          <span className="sr-only"> saved</span>
        </>
      )}
    </span>
  );
}
