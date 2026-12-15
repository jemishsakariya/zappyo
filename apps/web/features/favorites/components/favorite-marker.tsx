'use client';

import type { JSX } from 'react';

import { HeartMarker } from '@/features/catalog';

import { useFavorites } from '../hooks/use-favorites';

export type FavoriteMarkerProps = { slug: string };

/** The heart on a game card when the game is one of the visitor's favorites; nothing otherwise. */
export function FavoriteMarker({ slug }: FavoriteMarkerProps): JSX.Element | null {
  const { isFavorite } = useFavorites();
  return isFavorite(slug) ? <HeartMarker /> : null;
}
