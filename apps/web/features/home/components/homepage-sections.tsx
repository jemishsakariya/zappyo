import type { PublicAdsConfig, PublicHomepageSection } from '@zappyo/validation';
import { Button, Chip } from '@zappyo/ui';
import Link from 'next/link';
import type { JSX } from 'react';

import { RichText } from '@/components/rich-text';
import { AdSlot } from '@/features/ads';
import {
  CategoryCard,
  ContentPanel,
  GameCard,
  HeroSideTile,
  HorizontalStrip,
  SectionHeader,
  TileGrid,
} from '@/features/catalog';
import { FavoriteMarker, FavoritesSection } from '@/features/favorites';
import { RecentlyPlayedSection } from '@/features/recently-played';
import { routes } from '@/lib/routes';

import { largeTileIndexes, toHomepageBlocks, type HomepageBlock } from '../lib/homepage-blocks';
import { Hero } from './hero';
import { MostPlayedRow } from './most-played-row';
import { PromoBanner } from './promo-banner';

type Section<Type extends PublicHomepageSection['type']> = Extract<
  PublicHomepageSection,
  { type: Type }
>;

/** At most this many category chips beside "Trending now". */
const TRENDING_CHIPS = 6;

function headingIdOf(key: string): string {
  return `home-${key}`;
}

function FeaturedSection({ section }: { section: Section<'FEATURED'> }): JSX.Element | null {
  const [hero, ...others] = section.games;
  if (hero === undefined) {
    return null;
  }
  const sideTiles = others.slice(0, 4);
  return (
    <section
      aria-label={section.title}
      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-4"
    >
      <Hero game={hero} label={section.label} imageUrl={section.heroImageUrl} />
      {sideTiles.length === 0 ? null : (
        <ul className="grid grid-cols-2 gap-4">
          {sideTiles.map((game) => (
            <li key={game.slug} className="grid">
              <HeroSideTile game={game} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The "See all" link of a game section, where a page lists the same games. */
function seeAllOf(section: PublicHomepageSection): { href: string; label: string } | undefined {
  switch (section.type) {
    case 'NEW':
      return { href: routes.newGames(), label: 'See all' };
    case 'MOST_PLAYED':
      return { href: routes.popularGames(), label: 'See all' };
    case 'TRENDING':
      return { href: routes.trendingGames(), label: 'See all' };
    case 'CATEGORY':
      return { href: routes.category(section.category.slug), label: 'See all' };
    case 'COLLECTION':
      return { href: routes.collection(section.collection.slug), label: 'See all' };
    default:
      return undefined;
  }
}

function TrendingSection({ section }: { section: Section<'TRENDING'> }): JSX.Element {
  const headingId = headingIdOf(section.key);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3.5">
      <SectionHeader title={section.title} headingId={headingId}>
        {section.categories.length === 0 ? null : (
          // On a touch screen the rows are 10px apart, so each chip's 44px tap area stays its own.
          <ul className="flex flex-wrap gap-2 pointer-coarse:gap-y-2.5">
            {section.categories.slice(0, TRENDING_CHIPS).map((category) => (
              <li key={category.slug}>
                <Chip
                  href={routes.category(category.slug)}
                  {...(category.colorHue === null ? {} : { hue: category.colorHue })}
                  linkComponent={Link}
                >
                  {category.name}
                </Chip>
              </li>
            ))}
          </ul>
        )}
      </SectionHeader>
      <TileGrid
        games={section.games}
        largeTilePositions={largeTileIndexes(section.largeTilePositions)}
      />
    </section>
  );
}

function GameStripSection({
  section,
}: {
  section: Section<'NEW' | 'MANUAL' | 'CATEGORY' | 'COLLECTION'>;
}): JSX.Element {
  const headingId = headingIdOf(section.key);
  const link = seeAllOf(section);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3.5">
      <SectionHeader
        title={section.title}
        headingId={headingId}
        {...(link === undefined ? {} : { link })}
      />
      {/* Its own name, so the strip and its section are two distinct regions. */}
      <HorizontalStrip label={`${section.title}, scrolls sideways`}>
        {section.games.map((game) => (
          <li key={game.slug}>
            <GameCard game={game} variant="strip" marker={<FavoriteMarker slug={game.slug} />} />
          </li>
        ))}
      </HorizontalStrip>
    </section>
  );
}

function TileSection({ section }: { section: Section<'RECOMMENDED'> }): JSX.Element {
  const headingId = headingIdOf(section.key);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3.5">
      <SectionHeader title={section.title} headingId={headingId} />
      <TileGrid games={section.games} />
    </section>
  );
}

function MostPlayedSection({ section }: { section: Section<'MOST_PLAYED'> }): JSX.Element {
  const headingId = headingIdOf(section.key);
  const link = seeAllOf(section);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3.5">
      <SectionHeader
        title={section.title}
        headingId={headingId}
        {...(link === undefined ? {} : { link })}
      />
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-4 gap-y-1">
        {section.games.map((game, index) => (
          <li key={game.slug}>
            <MostPlayedRow rank={index + 1} game={game} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function CategoriesSection({ section }: { section: Section<'CATEGORIES'> }): JSX.Element {
  const headingId = headingIdOf(section.key);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3.5">
      <SectionHeader title={section.title} headingId={headingId} />
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
        {section.categories.map((category) => (
          <li key={category.slug}>
            <CategoryCard category={category} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function IntroBlock({ intro }: { intro: Section<'SEO_TEXT'> }): JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-title-intro">{intro.title}</h2>
      <RichText html={intro.bodyHtml} className="text-body text-mute" />
    </div>
  );
}

function DeveloperBlock({ developer }: { developer: Section<'DEVELOPER_CTA'> }): JSX.Element {
  return (
    <div className="flex flex-col items-start gap-3">
      <h2 className="text-title-small">{developer.heading}</h2>
      {developer.text === '' ? null : <p>{developer.text}</p>}
      <Button asChild variant="solid" size="lg">
        <Link href={routes.submitGame()}>{developer.linkLabel}</Link>
      </Button>
    </div>
  );
}

/** One section, drawn by the component of its type. */
type SectionProps = {
  section: PublicHomepageSection;
  adsConfig: PublicAdsConfig;
  /** Whether developers may submit games: the developer block shows only then (P6-FE-06). */
  submissionsOpen: boolean;
};

function HomepageSection({
  section,
  adsConfig,
  submissionsOpen,
}: SectionProps): JSX.Element | null {
  switch (section.type) {
    case 'FEATURED':
      return <FeaturedSection section={section} />;
    case 'TRENDING':
      return <TrendingSection section={section} />;
    case 'NEW':
    case 'MANUAL':
    case 'CATEGORY':
    case 'COLLECTION':
      return <GameStripSection section={section} />;
    case 'RECOMMENDED':
      return <TileSection section={section} />;
    case 'MOST_PLAYED':
      return <MostPlayedSection section={section} />;
    case 'CATEGORIES':
      return <CategoriesSection section={section} />;
    case 'PROMO_BANNER':
      return (
        <section aria-labelledby={headingIdOf(section.key)}>
          <PromoBanner {...section} headingId={headingIdOf(section.key)} />
        </section>
      );
    case 'SEO_TEXT':
      return (
        <ContentPanel>
          <IntroBlock intro={section} />
        </ContentPanel>
      );
    case 'DEVELOPER_CTA':
      return submissionsOpen ? (
        <ContentPanel>
          <DeveloperBlock developer={section} />
        </ContentPanel>
      ) : null;
    case 'FAVORITES':
      return (
        <FavoritesSection
          title={section.title}
          headingId={headingIdOf(section.key)}
          limit={section.limit}
        />
      );
    case 'RECENTLY_PLAYED':
      return (
        <RecentlyPlayedSection
          title={section.title}
          headingId={headingIdOf(section.key)}
          limit={section.limit}
        />
      );
    case 'AD_SLOT':
      return <AdSlot config={adsConfig} placement={section.placementKey} pageType="home" />;
  }
}

function Block({
  block,
  adsConfig,
  submissionsOpen,
}: {
  block: HomepageBlock;
  adsConfig: PublicAdsConfig;
  submissionsOpen: boolean;
}): JSX.Element | null {
  if (block.kind === 'intro') {
    return (
      <ContentPanel>
        <IntroBlock intro={block.intro} />
        {submissionsOpen ? <DeveloperBlock developer={block.developer} /> : null}
      </ContentPanel>
    );
  }
  return (
    <HomepageSection
      section={block.section}
      adsConfig={adsConfig}
      submissionsOpen={submissionsOpen}
    />
  );
}

export type HomepageSectionsProps = {
  sections: readonly PublicHomepageSection[];
  /** The site's ad configuration: an `AD_SLOT` section is drawn only when its placement is on. */
  adsConfig: PublicAdsConfig;
  /**
   * Whether developers may submit games (`submissionsOpen` in the public settings, decision 0028): while
   * closed the "Make games?" block is left out, alone or beside the intro text (P6-FE-06).
   */
  submissionsOpen: boolean;
};

/**
 * The homepage's sections in the order, with the titles, the admins set (P3-FE-04). The API leaves out
 * hidden sections and those with nothing to show; this draws each one with the component of its type.
 */
export function HomepageSections({
  sections,
  adsConfig,
  submissionsOpen,
}: HomepageSectionsProps): JSX.Element {
  return (
    <div className="flex flex-col gap-10">
      {toHomepageBlocks(sections).map((block) => (
        <Block
          key={block.kind === 'intro' ? block.intro.key : block.section.key}
          block={block}
          adsConfig={adsConfig}
          submissionsOpen={submissionsOpen}
        />
      ))}
    </div>
  );
}
