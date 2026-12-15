'use client';

import type { JSX } from 'react';

import { GameCard, HorizontalStrip, SectionHeader } from '@/features/catalog';
import { useGameTiles } from '@/hooks/use-game-tiles';
import { routes } from '@/lib/routes';

import { useFavorites } from '../hooks/use-favorites';

import { FavoriteMarker } from './favorite-marker';

export type FavoritesSectionProps = {
  title: string;
  /** The heading's id, which names the section. */
  headingId: string;
  /** The most games the strip shows (the section's setting). */
  limit: number;
};

/**
 * The homepage's favorites section: a strip of the visitor's newest favorites with "See all". It is drawn
 * only when there is a game to show, so a visitor without favorites never sees an empty block.
 */
export function FavoritesSection({
  title,
  headingId,
  limit,
}: FavoritesSectionProps): JSX.Element | null {
  const { slugs } = useFavorites();
  const { status, games } = useGameTiles(slugs === null ? null : slugs.slice(0, limit));
  if (status !== 'ready' || games.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3.5">
      <SectionHeader
        title={title}
        headingId={headingId}
        link={{ label: 'See all', href: routes.favorites() }}
      />
      <HorizontalStrip label={`${title}, scrolls sideways`}>
        {games.map((game) => (
          <li key={game.slug}>
            <GameCard game={game} variant="strip" marker={<FavoriteMarker slug={game.slug} />} />
          </li>
        ))}
      </HorizontalStrip>
    </section>
  );
}
