/**
 * Sitemap and robots data (P4-BE-04, kyp/frontend/seo.md section 5). The website builds `/sitemap.xml`,
 * `/sitemaps/{name}.xml` and `robots.txt` from these answers and caches them with its own tags; the API
 * gives only paths and change times.
 *
 * - `index()`: one row per type with its URL count and files (`SITEMAP_PAGE_SIZE` URLs each).
 * - `page(type, page)`: one file's entries. A page past the last file is `404`; an empty type's first page
 *   is an empty list.
 * - `robots()`: the paths `robots.txt` disallows, the fixed ones first, then the admin's.
 *
 * The `static` type holds the fixed pages that are always indexable and the blog categories with a published
 * post. The category and tag minimum games come from the cached `seo` settings.
 */
import type { DatabaseClient } from '@zappyo/database';
import {
  publicPaths,
  ROBOTS_ALWAYS_DISALLOWED,
  SITEMAP_PAGE_SIZE,
  SITEMAP_TYPES,
  type RobotsRules,
  type SeoSettings,
  type SitemapEntry,
  type SitemapIndex,
  type SitemapPage,
  type SitemapType,
} from '@zappyo/validation';
import type { PublicUrls } from '@zappyo/storage';

import { NotFoundError } from '../../common/errors/index.js';
import { buildPaginationMeta, type PageWindow } from '../../common/http/paginate.js';
import { mainUrlOf, variantsOf } from '../../common/media/media-urls.js';
import {
  sitemapRepository,
  type CatalogueMinimums,
  type SitemapRow,
  type SitemapTotals,
} from './sitemap.repository.js';

export interface SitemapService {
  index(): Promise<SitemapIndex>;
  page(type: SitemapType, page: number): Promise<SitemapPage>;
  robots(): Promise<RobotsRules>;
}

export interface SitemapServiceDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  /** The `seo` settings, cached (`SeoResolver.settings`). */
  seoSettings: () => Promise<SeoSettings>;
}

/** The fixed pages the `static` sitemap always lists (kyp/frontend/seo.md section 5). */
export const STATIC_SITEMAP_PATHS: readonly string[] = [
  publicPaths.home(),
  publicPaths.games(),
  publicPaths.newGames(),
  publicPaths.popularGames(),
  publicPaths.trendingGames(),
  publicPaths.faq(),
  publicPaths.blog(),
  publicPaths.contactUs(),
  publicPaths.submitGame(),
];

function entryOf(path: string, lastModified: Date | null, imageUrl: string | null = null) {
  return { path, lastModified: lastModified?.toISOString() ?? null, imageUrl };
}

function latestOf(rows: readonly SitemapRow[]): Date | null {
  return rows.reduce<Date | null>(
    (latest, row) => (latest === null || row.updatedAt > latest ? row.updatedAt : latest),
    null,
  );
}

export function createSitemapService({
  database,
  publicUrls,
  seoSettings,
}: SitemapServiceDependencies): SitemapService {
  const repository = sitemapRepository;

  async function minimums(): Promise<CatalogueMinimums> {
    const { categoryMinGamesToIndex, tagMinGamesToIndex } = await seoSettings();
    return { categoryMinGamesToIndex, tagMinGamesToIndex };
  }

  async function staticEntries(): Promise<SitemapEntry[]> {
    const blogCategories = await repository.blogCategories(database);
    return [
      ...STATIC_SITEMAP_PATHS.map((path) => entryOf(path, null)),
      ...blogCategories.map((row) => entryOf(publicPaths.blogCategory(row.slug), row.updatedAt)),
    ];
  }

  async function totalsOf(type: SitemapType): Promise<SitemapTotals> {
    switch (type) {
      case 'static': {
        const blogCategories = await repository.blogCategories(database);
        return {
          count: STATIC_SITEMAP_PATHS.length + blogCategories.length,
          lastModified: latestOf(blogCategories),
        };
      }
      case 'games':
        return repository.gameTotals(database);
      case 'categories':
        return repository.categoryTotals(database, await minimums());
      case 'tags':
        return repository.tagTotals(database, await minimums());
      case 'collections':
        return repository.collectionTotals(database);
      case 'pages':
        return repository.pageTotals(database);
      case 'blog':
        return repository.postTotals(database);
    }
  }

  async function entriesOf(type: SitemapType, window: PageWindow): Promise<SitemapEntry[]> {
    const rowsAt = (rows: SitemapRow[], pathOf: (slug: string) => string) =>
      rows.map((row) => entryOf(pathOf(row.slug), row.updatedAt));
    switch (type) {
      case 'static':
        return (await staticEntries()).slice(window.skip, window.skip + window.take);
      case 'games':
        return (await repository.gamesPage(database, window)).map((row) =>
          entryOf(
            publicPaths.game(row.slug),
            row.updatedAt,
            row.thumbnailVariants === null
              ? null
              : mainUrlOf(variantsOf({ variants: row.thumbnailVariants }, publicUrls)),
          ),
        );
      case 'categories':
        return rowsAt(
          await repository.categoriesPage(database, await minimums(), window),
          publicPaths.category,
        );
      case 'tags':
        return rowsAt(
          await repository.tagsPage(database, await minimums(), window),
          publicPaths.tag,
        );
      case 'collections':
        return rowsAt(await repository.collectionsPage(database, window), publicPaths.collection);
      case 'pages':
        return rowsAt(await repository.pagesPage(database, window), publicPaths.cmsPage);
      case 'blog':
        return rowsAt(await repository.postsPage(database, window), publicPaths.blogPost);
    }
  }

  return {
    async index() {
      const sitemaps = await Promise.all(
        SITEMAP_TYPES.map(async (type) => {
          const { count, lastModified } = await totalsOf(type);
          return {
            type,
            count,
            pages: Math.ceil(count / SITEMAP_PAGE_SIZE),
            lastModified: lastModified?.toISOString() ?? null,
          };
        }),
      );
      return { sitemaps };
    },

    async page(type, page) {
      const { count } = await totalsOf(type);
      const meta = buildPaginationMeta(page, SITEMAP_PAGE_SIZE, count);
      if (page > Math.max(1, meta.totalPages)) {
        throw new NotFoundError('NOT_FOUND', 'This sitemap has no such page.');
      }
      const skip = (page - 1) * SITEMAP_PAGE_SIZE;
      return { data: await entriesOf(type, { skip, take: SITEMAP_PAGE_SIZE }), meta };
    },

    async robots() {
      const { robotsDisallowedPaths } = await seoSettings();
      return {
        disallow: [...new Set([...ROBOTS_ALWAYS_DISALLOWED, ...robotsDisallowedPaths])],
        sitemapPath: publicPaths.sitemapIndex(),
      };
    },
  };
}
