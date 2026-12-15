import type { PublicGameSummary } from '@zappyo/validation';
import type { JSX } from 'react';

import { SectionHeader, TileGrid } from '@/features/catalog';

/** The most games the strip shows (prototype-reference.md section 4). */
export const POPULAR_STRIP_SIZE = 16;

export type PopularStripProps = {
  /** Trending games; the page's own game is left out here. */
  games: readonly PublicGameSummary[];
  /** The game of the page. */
  currentSlug: string;
};

/**
 * "Popular right now" below the game (ui-ux-design-system.md 7.4, `PopularStrip`): the trending tile grid
 * with the first tile 2×2, without the game the visitor is on. Nothing when there are no other games.
 */
export function PopularStrip({ games, currentSlug }: PopularStripProps): JSX.Element | null {
  const others = games.filter((game) => game.slug !== currentSlug).slice(0, POPULAR_STRIP_SIZE);
  if (others.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="popular-right-now" className="flex flex-col gap-3.5">
      <SectionHeader title="Popular right now" headingId="popular-right-now" />
      <TileGrid games={others} largeTilePositions={[0]} />
    </section>
  );
}
