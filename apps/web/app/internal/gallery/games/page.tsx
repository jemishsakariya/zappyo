import type { PublicGameSummary } from '@zappyo/validation';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX, ReactNode } from 'react';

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

/*
 * The game surfaces of the gallery (P3-FE-02): tiles, cards and grids with sample games, for review and for
 * the screenshot tests. Like the main gallery it answers only when WEB_ENABLE_GALLERY is true. The sample
 * games are invented; their artwork is the category swatch, plus our own icon on two of them.
 */

export const metadata: Metadata = {
  title: 'Game surfaces · Component gallery · Zappyo',
  robots: { index: false, follow: false },
};

const ICON = '/brand/zappyo-icon.webp';

const CATEGORIES = [
  { slug: 'action', name: 'Action', colorHue: 25 },
  { slug: 'puzzle', name: 'Puzzle', colorHue: 200 },
  { slug: 'racing', name: 'Racing', colorHue: 60 },
  { slug: 'arcade', name: 'Arcade', colorHue: 330 },
  { slug: 'sports', name: 'Sports', colorHue: 145 },
  { slug: 'strategy', name: 'Strategy', colorHue: 275 },
] as const;

const TITLES = [
  'Block Drop',
  'Neon Drift',
  'Pocket Golf',
  'Star Hopper',
  'Tower Siege',
  'Word Garden',
  'Pixel Rally',
  'Bubble Pop Deluxe With A Long Name',
  'Moon Miner',
  'Card Clash',
  'Jelly Jump',
  'River Raft',
  'Sky Builder',
  'Maze Runner',
  'Fruit Stack',
  'Rocket Dash',
];

function sampleGame(title: string, index: number): PublicGameSummary {
  const category = index === 5 ? null : (CATEGORIES[index % CATEGORIES.length] ?? null);
  return {
    slug: title.toLowerCase().replaceAll(' ', '-'),
    title,
    shortDescription: `${title}: a sample game for the gallery.`,
    iconUrl: null,
    thumbnailUrl: index === 2 || index === 9 ? ICON : null,
    primaryCategory: category === null ? null : { ...category },
    badge: index % 7 === 0 ? 'NEW' : null,
    playsCount: 0,
    rating: index % 3 === 0 ? { likes: 90 + index, dislikes: 10, likePercent: 90 - index } : null,
    supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
    publishedAt: '2026-12-01T10:00:00.000Z',
  };
}

const GAMES = TITLES.map(sampleGame);

/** Every badge, so the screenshot shows all three. */
const BADGED = GAMES.slice(0, 3).map((game, index) => ({
  ...game,
  badge: (['NEW', 'HOT', 'TOP'] as const)[index] ?? null,
}));

function Section({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="flex flex-col gap-3.5 border-t border-line pt-6">
      <h2 className="text-title-section">{title}</h2>
      {children}
    </section>
  );
}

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
