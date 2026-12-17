/**
 * The database reads behind the public game resources (decisions BE-0011 and BE-0013). They select only the
 * columns the public mapper may show, so an internal field cannot reach a public answer by accident, and every
 * list applies the one rule of what is public (common/catalogue/public-games.ts).
 */
import { sql, type DatabaseClient } from '@zappyo/database';
import type { PublicGameSort, SupportedDevice } from '@zappyo/validation';

import {
  PUBLIC_GAME_SQL,
  PUBLIC_GAME_WHERE,
  VISIBLE_CATALOGUE_WHERE as VISIBLE,
  type GameWhere,
} from '../../common/catalogue/public-games.js';

/** Prisma's column-choice type for games, which `@zappyo/database` does not export by name. */
type GameSelect = NonNullable<
  NonNullable<Parameters<DatabaseClient['game']['findMany']>[0]>['select']
>;

/** The media roles a tile or card shows. */
export const PUBLIC_GAME_MEDIA_ROLES = ['ICON', 'THUMBNAIL'] as const;
/** The media roles the game page shows. */
/** The game page's images; `SOCIAL` and `FEATURED` are only for its sharing image (the `seo` block). */
export const PUBLIC_GAME_PAGE_MEDIA_ROLES = [
  'ICON',
  'THUMBNAIL',
  'SCREENSHOT',
  'SOCIAL',
  'FEATURED',
] as const;

const CATEGORY_REF_SELECT = {
  slug: true,
  name: true,
  colorHue: true,
  isVisible: true,
  deletedAt: true,
} as const;

/** What `commonGamePlay` reads to work out the devices and the play settings. */
const RUNTIME_CONFIG_SELECT = {
  aspectRatio: true,
  orientation: true,
  isFullscreenAllowed: true,
  isDesktopOnly: true,
  loadingTimeoutSeconds: true,
  iframePermissions: true,
  sandboxFlags: true,
  isCrossOriginIsolated: true,
  runtimeParameters: true,
  sdkCapabilities: true,
  minMemoryMb: true,
} as const;

/** The columns of a tile or card. */
const SUMMARY_SELECT = {
  slug: true,
  title: true,
  shortDescription: true,
  supportedDevices: true,
  playsCount: true,
  likesCount: true,
  dislikesCount: true,
  publishedAt: true,
  hasHotBadge: true,
  hasTopBadge: true,
  primaryCategory: { select: CATEGORY_REF_SELECT },
  runtimeConfig: { select: { isDesktopOnly: true } },
  media: {
    where: { role: { in: [...PUBLIC_GAME_MEDIA_ROLES] }, mediaAsset: { status: 'READY' } },
    select: { role: true, mediaAsset: { select: { variants: true } } },
  },
} satisfies GameSelect;

/** The columns of the game page, `play` included. */
const PAGE_SELECT = {
  id: true,
  slug: true,
  isIndexable: true,
  title: true,
  shortDescription: true,
  longDescriptionHtml: true,
  howToPlayHtml: true,
  featuresHtml: true,
  tipsHtml: true,
  additionalContentHtml: true,
  controls: true,
  developerName: true,
  developerWebsite: true,
  publisher: true,
  language: true,
  ageClassification: true,
  isAdsEnabled: true,
  releasedAt: true,
  publishedAt: true,
  contentUpdatedAt: true,
  playsCount: true,
  likesCount: true,
  dislikesCount: true,
  hasHotBadge: true,
  hasTopBadge: true,
  gameKey: true,
  integrationMethod: true,
  gameType: true,
  externalUrl: true,
  supportedDevices: true,
  primaryCategory: { select: CATEGORY_REF_SELECT },
  categories: {
    where: { category: VISIBLE },
    select: { category: { select: CATEGORY_REF_SELECT } },
    orderBy: { category: { name: 'asc' } },
  },
  tags: {
    where: { tag: VISIBLE },
    select: { tag: { select: { slug: true, name: true } } },
    orderBy: { tag: { name: 'asc' } },
  },
  activeBuild: { select: { id: true, entryPoint: true, status: true, filesDeletedAt: true } },
  runtimeConfig: { select: RUNTIME_CONFIG_SELECT },
  media: {
    where: { role: { in: [...PUBLIC_GAME_PAGE_MEDIA_ROLES] }, mediaAsset: { status: 'READY' } },
    select: {
      role: true,
      mediaAsset: { select: { variants: true, altText: true } },
    },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  },
} satisfies GameSelect;

/**
 * The public orders (decision BE-0013, P7-BE-06). Popular and Trending follow the scores `compute-trending`
 * stores (kyp/backend/analytics.md section 8), and the admins' manual order (`sort_order`, then newest
 * first) breaks ties, so a new site without analytics keeps that order. Top rated puts the most liked first,
 * then the Popular order. The id ends every order, so pages never overlap.
 */
const MANUAL_ORDER = [{ sortOrder: 'asc' }, { publishedAt: 'desc' }, { id: 'desc' }] as const;
export const PUBLIC_GAME_ORDERS = {
  popular: [{ popularityScore: 'desc' }, ...MANUAL_ORDER],
  trending: [{ trendingScore: 'desc' }, ...MANUAL_ORDER],
  new: [{ publishedAt: 'desc' }, { id: 'desc' }],
  rated: [
    { likesCount: 'desc' },
    { dislikesCount: 'asc' },
    { popularityScore: 'desc' },
    ...MANUAL_ORDER,
  ],
} as const;

export interface PublicGameFilters {
  category?: string | undefined;
  tag?: string | undefined;
  device?: SupportedDevice | undefined;
}

/** Games that run on the device. A desktop-only game runs on a desktop alone, whatever else it lists. */
function deviceWhere(device: SupportedDevice): GameWhere {
  return device === 'DESKTOP'
    ? { supportedDevices: { has: device } }
    : {
        supportedDevices: { has: device },
        OR: [{ runtimeConfig: { is: null } }, { runtimeConfig: { is: { isDesktopOnly: false } } }],
      };
}

function listWhere({ category, tag, device }: PublicGameFilters): GameWhere {
  return {
    AND: [
      PUBLIC_GAME_WHERE,
      ...(category === undefined
        ? []
        : [{ categories: { some: { category: { slug: category, ...VISIBLE } } } }]),
      ...(tag === undefined ? [] : [{ tags: { some: { tag: { slug: tag, ...VISIBLE } } } }]),
      ...(device === undefined ? [] : [deviceWhere(device)]),
    ],
  };
}

async function findPage(
  database: DatabaseClient,
  filters: PublicGameFilters,
  sort: PublicGameSort,
  page: { skip: number; take: number },
) {
  const where = listWhere(filters);
  const [rows, total] = await Promise.all([
    database.game.findMany({
      where,
      select: SUMMARY_SELECT,
      orderBy: [...PUBLIC_GAME_ORDERS[sort]],
      skip: page.skip,
      take: page.take,
    }),
    database.game.count({ where }),
  ]);
  return { rows, total };
}

async function findPublishedBySlug(database: DatabaseClient, slug: string) {
  return database.game.findFirst({
    where: { slug, status: 'PUBLISHED', deletedAt: null, isDisabled: false },
    select: PAGE_SELECT,
  });
}

/**
 * Games related to a public game, best first: a game in the same primary category scores 1, and each shared
 * visible tag scores 1 more; ties follow the Popular order. Only public games, never the game itself.
 *
 * Only the games that share something are scored: they are found from the source game's category and tags
 * through their indexes, so the cost follows the size of that category and those tags, not the catalogue
 * (P8-BE-06: scoring every public game read 53,000 buffers on 5,000 games; kyp/backend/performance.md).
 */
async function findRelated(database: DatabaseClient, slug: string, limit: number) {
  const ranked = await database.$queryRaw<{ id: string }[]>(sql`
    WITH source AS MATERIALIZED (
      SELECT g.id, g.primary_category_id FROM games g WHERE g.slug = ${slug} AND g.deleted_at IS NULL
    ),
    shared AS (
      SELECT g.id AS game_id FROM source s JOIN games g ON g.primary_category_id = s.primary_category_id
      UNION ALL
      SELECT other.game_id
      FROM source s
        JOIN game_tags own ON own.game_id = s.id
        JOIN tags t ON t.id = own.tag_id AND t.is_visible AND t.deleted_at IS NULL
        JOIN game_tags other ON other.tag_id = own.tag_id
    ),
    scored AS (
      SELECT game_id, count(*) AS score FROM shared GROUP BY game_id
    )
    SELECT g.id
    FROM scored JOIN games g ON g.id = scored.game_id CROSS JOIN source s
    WHERE g.id <> s.id AND ${PUBLIC_GAME_SQL}
    ORDER BY scored.score DESC, g.popularity_score DESC, g.sort_order ASC, g.published_at DESC, g.id DESC
    LIMIT ${limit}`);
  return findSummariesByIds(
    database,
    ranked.map((row) => row.id),
  );
}

/**
 * The tile rows of these games, in the order given. The ids come from a ranking query that already applied
 * the public rule; the rule is checked again here, so a game that stopped being public in between is left out.
 */
async function findSummariesByIds(database: DatabaseClient, ids: readonly string[]) {
  if (ids.length === 0) {
    return [];
  }
  const rows = await database.game.findMany({
    where: { AND: [{ id: { in: [...ids] } }, PUBLIC_GAME_WHERE] },
    select: { id: true, ...SUMMARY_SELECT },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row === undefined ? [] : [row];
  });
}

/** The tile rows of the public games among these slugs, in the order given (unknown slugs left out). */
async function findSummariesBySlugs(database: DatabaseClient, slugs: readonly string[]) {
  if (slugs.length === 0) {
    return [];
  }
  const rows = await database.game.findMany({
    where: { AND: [{ slug: { in: [...slugs] } }, PUBLIC_GAME_WHERE] },
    select: SUMMARY_SELECT,
  });
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  return slugs.flatMap((slug) => {
    const row = bySlug.get(slug);
    return row === undefined ? [] : [row];
  });
}

export type PublicGameSummaryRow = Awaited<ReturnType<typeof findPage>>['rows'][number];
export type PublicGameRow = NonNullable<Awaited<ReturnType<typeof findPublishedBySlug>>>;

export interface PublicGamesRepository {
  /** One page of public games and how many match in all. */
  findPage(
    database: DatabaseClient,
    filters: PublicGameFilters,
    sort: PublicGameSort,
    page: { skip: number; take: number },
  ): Promise<{ rows: PublicGameSummaryRow[]; total: number }>;
  /**
   * A published game that is not in the bin and not disabled, or `null`. Whether it has something to play
   * is `toGamePlay`'s to say.
   */
  findPublishedBySlug(database: DatabaseClient, slug: string): Promise<PublicGameRow | null>;
  /** The tile rows of these public games, in the order given; a game that is not public is left out. */
  findSummariesByIds(
    database: DatabaseClient,
    ids: readonly string[],
  ): Promise<Array<PublicGameSummaryRow & { id: string }>>;
  /** The tile rows of the public games among these slugs, in the order given. */
  findSummariesBySlugs(
    database: DatabaseClient,
    slugs: readonly string[],
  ): Promise<PublicGameSummaryRow[]>;
  /** Up to `limit` public games related to this one, best first. */
  findRelated(
    database: DatabaseClient,
    slug: string,
    limit: number,
  ): Promise<PublicGameSummaryRow[]>;
}

export function createPublicGamesRepository(): PublicGamesRepository {
  return { findPage, findPublishedBySlug, findSummariesByIds, findSummariesBySlugs, findRelated };
}
