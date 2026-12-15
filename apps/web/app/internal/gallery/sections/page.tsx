import { Chip } from '@zappyo/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';

import {
  CategoryCard,
  ContentPanel,
  GameCard,
  HorizontalStrip,
  SectionHeader,
} from '@/features/catalog';
import { Hero, MostPlayedRow } from '@/features/home';
import { ContinueCard } from '@/features/recently-played';
import { getConfig } from '@/lib/config';
import { routes } from '@/lib/routes';

import { GallerySection } from '../_parts/gallery-section';
import { SAMPLE_CATEGORIES, SAMPLE_GAMES } from '../_parts/sample-games';

/*
 * The section and row components of the gallery (P3-FE-03), with sample games, for review and for the
 * screenshot tests. It answers only when WEB_ENABLE_GALLERY is true.
 */

export const metadata: Metadata = {
  title: 'Sections · Component gallery · Zappyo',
  robots: { index: false, follow: false },
};

/** `/internal/gallery/sections`. */
export default function SectionsGalleryPage(): JSX.Element {
  if (!getConfig().galleryEnabled) {
    notFound();
  }
  const [first, , third] = SAMPLE_GAMES;

  return (
    <div className="flex flex-col gap-10 pb-6">
      <header className="flex flex-col gap-2">
        <p className="label-mono text-mute">Development only</p>
        <h1 className="text-display-list">Sections</h1>
      </header>

      <GallerySection title="Hero">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-4">
          {third === undefined ? null : (
            <Hero
              game={{ ...third, playsCount: 133_000 }}
              label="Game of the week"
              imageUrl={null}
            />
          )}
          {first === undefined ? null : <Hero game={first} label="Featured" imageUrl={null} />}
        </div>
      </GallerySection>

      <GallerySection title="Section headers">
        <SectionHeader title="New this week" link={{ href: routes.newGames(), label: 'See all' }} />
        <SectionHeader title="Trending now">
          <div className="flex flex-wrap gap-2">
            {SAMPLE_CATEGORIES.slice(0, 4).map((category) => (
              <Chip
                key={category.slug}
                href={routes.category(category.slug)}
                hue={category.colorHue}
                linkComponent={Link}
              >
                {category.name}
              </Chip>
            ))}
          </div>
        </SectionHeader>
      </GallerySection>

      <GallerySection title="Continue playing">
        <HorizontalStrip label="Continue playing">
          {SAMPLE_GAMES.slice(0, 6).map((game) => (
            <li key={game.slug}>
              <ContinueCard game={game} />
            </li>
          ))}
        </HorizontalStrip>
      </GallerySection>

      <GallerySection title="New this week">
        <HorizontalStrip label="New this week">
          {SAMPLE_GAMES.slice(0, 8).map((game) => (
            <li key={game.slug}>
              <GameCard game={game} variant="strip" />
            </li>
          ))}
        </HorizontalStrip>
      </GallerySection>

      <GallerySection title="Popular categories">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
          {SAMPLE_CATEGORIES.map((category, index) => (
            <li key={category.slug}>
              <CategoryCard category={{ ...category, gamesCount: index * 7 + 1 }} />
            </li>
          ))}
          <li>
            <CategoryCard
              category={{ slug: 'other', name: 'Other', colorHue: null, gamesCount: 0 }}
            />
          </li>
        </ul>
      </GallerySection>

      <GallerySection title="Most played">
        <ol className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-4 gap-y-1">
          {SAMPLE_GAMES.slice(0, 9).map((game, index) => (
            <li key={game.slug}>
              <MostPlayedRow
                rank={index + 1}
                game={{ ...game, playsCount: index === 0 ? 4_900_000 : 0 }}
              />
            </li>
          ))}
        </ol>
      </GallerySection>

      <GallerySection title="Content panel">
        <ContentPanel>
          <section className="flex flex-col gap-3">
            <h2 className="text-title-intro">Free online games. No downloads, no installs.</h2>
            <p>Play hundreds of games right in your browser, on any device.</p>
          </section>
          <section className="flex flex-col gap-3">
            <h3 className="text-title-small font-bold">Make games?</h3>
            <p>Send us your HTML5 game and reach new players.</p>
          </section>
        </ContentPanel>
      </GallerySection>
    </div>
  );
}
