import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import {
  GameCard,
  GameCardSkeleton,
  GameGrid,
  GameGridSkeleton,
  HeartMarker,
  HeroSideTile,
  TileGrid,
  TileGridSkeleton,
} from '@/features/catalog';
import { getConfig } from '@/lib/config';

import { GallerySection as Section } from '../_parts/gallery-section';
import { BADGED_GAMES as BADGED, SAMPLE_GAMES as GAMES } from '../_parts/sample-games';

/*
 * The game surfaces of the gallery (P3-FE-02): tiles, cards and grids with sample games, for review and for
 * the screenshot tests. Like the main gallery it answers only when WEB_ENABLE_GALLERY is true.
 */

export const metadata: Metadata = {
  title: 'Game surfaces · Component gallery · Zappyo',
  robots: { index: false, follow: false },
};

/** `/internal/gallery/games`. */
export default function GameSurfacesGalleryPage(): JSX.Element {
  if (!getConfig().galleryEnabled) {
    notFound();
  }

  return (
    <div className="flex flex-col gap-10 pb-6">
      <header className="flex flex-col gap-2">
        <p className="label-mono text-mute">Development only</p>
        <h1 className="text-display-list">Game surfaces</h1>
      </header>

      <Section title="Tile grid">
        <TileGrid games={GAMES} largeTilePositions={[0, 9]} />
      </Section>

      <Section title="Badges on tiles">
        <TileGrid games={BADGED} largeTilePositions={[2]} />
      </Section>

      <Section title="Hero side tiles">
        <ul className="grid grid-cols-2 gap-4 tablet:max-w-120">
          {BADGED.concat(GAMES.slice(3, 4)).map((game) => (
            <li key={game.slug} className="grid">
              <HeroSideTile game={game} />
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Game grid">
        <GameGrid
          games={GAMES.slice(0, 8)}
          markerFor={(game) => (game.slug === 'pocket-golf' ? <HeartMarker /> : null)}
        />
      </Section>

      <Section title="Strip cards">
        <div className="flex gap-3.5 overflow-x-auto pb-2">
          {GAMES.slice(0, 6).map((game) => (
            <GameCard key={game.slug} game={game} variant="strip" />
          ))}
        </div>
      </Section>

      <Section title="Loading">
        <TileGridSkeleton count={8} label="Loading tiles" />
        <GameGridSkeleton count={4} label="Loading cards" />
        <div className="flex gap-3.5">
          <GameCardSkeleton variant="strip" />
          <GameCardSkeleton variant="strip" />
        </div>
      </Section>
    </div>
  );
}
