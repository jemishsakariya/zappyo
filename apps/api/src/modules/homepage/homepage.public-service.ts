/**
 * `GET /v1/homepage` (decision BE-0017): the visible sections in order, each resolved to what the website
 * draws. Reads are batched by kind, so the number of queries does not grow with sections or games:
 *
 * 1. the visible sections; 2. the hand-picked lists; 3. one id list per automatic order in use; 4. the
 * category tree; 5. every category section's games; 6. every collection section's games; 7. the tiles of
 * every game named; 8. the hero images.
 *
 * A section with nothing to show (no public games, a hidden or deleted category, an unpublished or deleted
 * collection, settings that no longer fit its type) is left out, never an error.
 *
 * The resolved page is kept in Redis for 5 minutes (`CACHED_READS.homepage`, BE-0019); every change tagged
 * `home` makes it stale.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  HOMEPAGE_SECTION_SETTINGS,
  parseHomepageSectionSettings,
  PublicHomepageSectionSchema,
  usesManualGames,
  type PublicCategoryListItem,
  type PublicGameSummary,
  type PublicHomepageSection,
} from '@zappyo/validation';

import { z } from 'zod';

import type { Cache } from '../../common/cache/cache.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import { readyImageUrlOf } from '../../common/media/media-urls.js';
import type { PublicCategoriesService } from '../categories/categories.public-service.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import type {
  CollectionGamesRow,
  HomepageGameOrder,
  HomepageRepository,
  HomepageSectionRow,
} from './homepage.repository.js';

export interface PublicHomepageDependencies {
  database: DatabaseClient;
  repository: HomepageRepository;
  publicUrls: Pick<PublicUrls, 'media'>;
  publicGames: Pick<PublicGamesService, 'summariesById'>;
  publicCategories: Pick<PublicCategoriesService, 'listTreeWithIds'>;
  cache: Pick<Cache, 'getOrLoad'>;
}

const PublicHomepageSectionsSchema = z.array(PublicHomepageSectionSchema);

export interface PublicHomepageService {
  getHomepage(): Promise<PublicHomepageSection[]>;
}

/** A visible section whose settings still fit its type. */
interface Planned {
  row: HomepageSectionRow;
  settings: Record<string, unknown>;
}

/** The automatic order behind each game type (BE-0017). */
const AUTOMATIC_ORDER = {
  FEATURED: 'featured',
  TRENDING: 'trending',
  NEW: 'new',
  MOST_PLAYED: 'mostPlayed',
  RECOMMENDED: 'rated',
} as const satisfies Record<string, HomepageGameOrder>;

type AutomaticType = keyof typeof AUTOMATIC_ORDER;

function isAutomaticType(type: string): type is AutomaticType {
  return type in AUTOMATIC_ORDER;
}

function numberOf(settings: Record<string, unknown>, field: string): number {
  const value = settings[field];
  return typeof value === 'number' ? value : 0;
}

function stringOf(settings: Record<string, unknown>, field: string): string {
  const value = settings[field];
  return typeof value === 'string' ? value : '';
}

export function createPublicHomepageService({
  database,
  repository,
  publicUrls,
  publicGames,
  publicCategories,
  cache,
}: PublicHomepageDependencies): PublicHomepageService {
  const { name, group, ttlSeconds } = CACHED_READS.homepage;
  return {
    getHomepage: () =>
      cache.getOrLoad(name, { ttlSeconds, group, schema: PublicHomepageSectionsSchema }, resolve),
  };

  async function resolve(): Promise<PublicHomepageSection[]> {
    const planned: Planned[] = (await repository.listVisible(database)).flatMap((row) => {
      const parsed = parseHomepageSectionSettings(row.type, row.settings);
      return parsed.success ? [{ row, settings: parsed.data }] : [];
    });

    // Hand-picked lists.
    const manual = planned.filter(({ row, settings }) => usesManualGames(row.type, settings));
    const manualIds = await repository.findGameIds(
      database,
      manual.map(({ row }) => row.id),
    );

    // One id list per automatic order in use, long enough for the longest section. Featured fills up
    // with trending games, so trending is read long enough for that too.
    const wanted = new Map<HomepageGameOrder, number>();
    const want = (order: HomepageGameOrder, limit: number) => {
      wanted.set(order, Math.max(wanted.get(order) ?? 0, limit));
    };
    for (const { row, settings } of planned) {
      if (isAutomaticType(row.type) && !usesManualGames(row.type, settings)) {
        const limit = numberOf(settings, 'limit');
        want(AUTOMATIC_ORDER[row.type], limit);
        if (row.type === 'FEATURED') {
          want('trending', limit * 2);
        }
      }
    }
    const automaticIds = new Map<HomepageGameOrder, string[]>(
      await Promise.all(
        [...wanted].map(
          async ([order, limit]) =>
            [order, await repository.topGameIds(database, order, limit)] as const,
        ),
      ),
    );

    // The category tree, when a section shows categories.
    const needsTree = planned.some(({ row, settings }) =>
      row.type === 'CATEGORIES' || row.type === 'CATEGORY'
        ? true
        : row.type === 'TRENDING' && numberOf(settings, 'chipCount') > 0,
    );
    const tree = needsTree ? await publicCategories.listTreeWithIds() : [];
    const visibleCategories = new Map(tree.map((entry) => [entry.id, entry.category]));
    const featuredCategories = tree
      .map((entry) => entry.category)
      .filter((category) => category.isFeatured);

    // Every category section's and collection section's games, one query each.
    const categorySections = planned.filter(({ row }) => row.type === 'CATEGORY');
    const categoryIds = [
      ...new Set(
        categorySections
          .map(({ settings }) => stringOf(settings, 'categoryId'))
          .filter((id) => visibleCategories.has(id)),
      ),
    ];
    const collectionSections = planned.filter(({ row }) => row.type === 'COLLECTION');
    const longest = (sections: Planned[]) =>
      Math.max(0, ...sections.map(({ settings }) => numberOf(settings, 'limit')));
    const [categoryGameIds, collectionGames] = await Promise.all([
      repository.categoryGameIds(database, categoryIds, longest(categorySections)),
      repository.collectionGames(
        database,
        [...new Set(collectionSections.map(({ settings }) => stringOf(settings, 'collectionId')))],
        longest(collectionSections),
      ),
    ]);

    // Which game ids each game section shows, in order (before the public check of the tiles).
    const featuredFill = (limit: number) => {
      const featured = automaticIds.get('featured') ?? [];
      const trending = (automaticIds.get('trending') ?? []).filter((id) => !featured.includes(id));
      return [...featured, ...trending].slice(0, limit);
    };
    const idsOf = ({ row, settings }: Planned): string[] => {
      const limit = numberOf(settings, 'limit');
      if (usesManualGames(row.type, settings)) {
        return (manualIds.get(row.id) ?? []).slice(0, limit);
      }
      if (row.type === 'FEATURED') {
        return featuredFill(limit);
      }
      if (isAutomaticType(row.type)) {
        return (automaticIds.get(AUTOMATIC_ORDER[row.type]) ?? []).slice(0, limit);
      }
      if (row.type === 'CATEGORY') {
        return (categoryGameIds.get(stringOf(settings, 'categoryId')) ?? []).slice(0, limit);
      }
      if (row.type === 'COLLECTION') {
        return (collectionGames.get(stringOf(settings, 'collectionId'))?.gameIds ?? []).slice(
          0,
          limit,
        );
      }
      return [];
    };
    const sectionIds = new Map(planned.map((section) => [section.row.id, idsOf(section)]));

    // The tiles of every game named, then each section's own list of public games.
    const tiles = await publicGames.summariesById([...new Set([...sectionIds.values()].flat())]);
    const gamesOf = (section: Planned): Array<{ id: string; game: PublicGameSummary }> =>
      (sectionIds.get(section.row.id) ?? []).flatMap((id) => {
        const game = tiles.get(id);
        return game === undefined ? [] : [{ id, game }];
      });

    // The hero image of each featured section's first game.
    const heroIds = planned
      .filter(({ row }) => row.type === 'FEATURED')
      .flatMap((section) =>
        gamesOf(section)
          .slice(0, 1)
          .map(({ id }) => id),
      );
    const heroImages = await repository.featuredImages(database, heroIds);

    return planned.flatMap((section) =>
      resolveSection(section, {
        games: gamesOf(section),
        featuredCategories,
        visibleCategories,
        collectionGames,
        heroImageUrl: (gameId) => readyImageUrlOf(heroImages.get(gameId) ?? null, publicUrls),
      }),
    );
  }
}

interface Resolved {
  games: Array<{ id: string; game: PublicGameSummary }>;
  featuredCategories: PublicCategoryListItem[];
  visibleCategories: Map<string, PublicCategoryListItem>;
  collectionGames: Map<string, CollectionGamesRow>;
  heroImageUrl: (gameId: string) => string | null;
}

/** One section as the website draws it, or nothing when it has nothing to show. */
function resolveSection(
  { row, settings }: Planned,
  { games, featuredCategories, visibleCategories, collectionGames, heroImageUrl }: Resolved,
): PublicHomepageSection[] {
  const base = { key: row.key, title: row.title };
  const tiles = games.map(({ game }) => game);
  // The settings were checked when the section was planned; parsing again gives them their type.
  const typed = HOMEPAGE_SECTION_SETTINGS;

  switch (row.type) {
    case 'FEATURED': {
      const hero = games[0];
      return hero === undefined
        ? []
        : [
            {
              ...base,
              type: 'FEATURED',
              label: typed.FEATURED.parse(settings).label,
              games: tiles,
              heroImageUrl: heroImageUrl(hero.id),
            },
          ];
    }
    case 'TRENDING': {
      const trending = typed.TRENDING.parse(settings);
      return tiles.length === 0
        ? []
        : [
            {
              ...base,
              type: 'TRENDING',
              games: tiles,
              largeTilePositions: trending.largeTilePositions.filter(
                (position) => position <= tiles.length,
              ),
              categories: featuredCategories.slice(0, trending.chipCount),
            },
          ];
    }
    case 'NEW':
    case 'MOST_PLAYED':
    case 'RECOMMENDED':
    case 'MANUAL':
      return tiles.length === 0 ? [] : [{ ...base, type: row.type, games: tiles }];
    case 'CATEGORY': {
      const category = visibleCategories.get(typed.CATEGORY.parse(settings).categoryId);
      return category === undefined || tiles.length === 0
        ? []
        : [
            {
              ...base,
              type: 'CATEGORY',
              games: tiles,
              category: { slug: category.slug, name: category.name, colorHue: category.colorHue },
            },
          ];
    }
    case 'COLLECTION': {
      const collection = collectionGames.get(typed.COLLECTION.parse(settings).collectionId);
      return collection === undefined || tiles.length === 0
        ? []
        : [
            {
              ...base,
              type: 'COLLECTION',
              games: tiles,
              collection: { slug: collection.slug, title: collection.title },
            },
          ];
    }
    case 'CATEGORIES': {
      const categories = featuredCategories.slice(0, typed.CATEGORIES.parse(settings).limit);
      return categories.length === 0 ? [] : [{ ...base, type: 'CATEGORIES', categories }];
    }
    case 'RECENTLY_PLAYED':
    case 'FAVORITES':
      return [{ ...base, type: row.type, limit: numberOf(settings, 'limit') }];
    case 'PROMO_BANNER': {
      const banner = typed.PROMO_BANNER.parse(settings);
      return [
        {
          ...base,
          type: 'PROMO_BANNER',
          headline: banner.headline,
          text: banner.text,
          linkUrl: banner.linkUrl,
          linkLabel: banner.linkLabel,
          colorHue: banner.colorHue,
        },
      ];
    }
    case 'SEO_TEXT': {
      const bodyHtml = typed.SEO_TEXT.parse(settings).bodyHtml;
      return bodyHtml === '' ? [] : [{ ...base, type: 'SEO_TEXT', bodyHtml }];
    }
    case 'AD_SLOT':
      return [
        { ...base, type: 'AD_SLOT', placementKey: typed.AD_SLOT.parse(settings).placementKey },
      ];
    case 'DEVELOPER_CTA': {
      const cta = typed.DEVELOPER_CTA.parse(settings);
      return [
        {
          ...base,
          type: 'DEVELOPER_CTA',
          heading: cta.heading,
          text: cta.text,
          linkLabel: cta.linkLabel,
        },
      ];
    }
  }
}
