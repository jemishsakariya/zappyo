/**
 * The database reads behind the public game resources (decisions BE-0011 and BE-0013). They select only the
 * columns the public mapper may show, so an internal field cannot reach a public answer by accident, and every
 * read applies the one rule of what is public: published, not in the bin, not disabled, something to play.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicGameSort, SupportedDevice } from '@zappyo/validation';

/** Prisma's filter and column-choice types for games, which `@zappyo/database` does not export by name. */
type GameFindMany = NonNullable<Parameters<DatabaseClient['game']['findMany']>[0]>;
type GameWhere = NonNullable<GameFindMany['where']>;
type GameSelect = NonNullable<GameFindMany['select']>;

/** The media roles a tile or card shows. */
export const PUBLIC_GAME_MEDIA_ROLES = ['ICON', 'THUMBNAIL'] as const;
/** The media roles the game page shows. */
export const PUBLIC_GAME_PAGE_MEDIA_ROLES = ['ICON', 'THUMBNAIL', 'SCREENSHOT'] as const;

/**
 * What is public, as a query: published, not in the bin, not disabled, and something to play (an external
 * address, or an active build that is ready and still has its files). `toGamePlay` applies the same rule to
 * one game; the related-games query below repeats it in SQL.
 */
const PUBLIC_GAME_WHERE: GameWhere = {
  status: 'PUBLISHED',
  deletedAt: null,
  isDisabled: false,
  OR: [
    { integrationMethod: 'EXTERNAL_URL', externalUrl: { not: null } },
    {
      integrationMethod: { not: 'EXTERNAL_URL' },
      activeBuild: { is: { status: 'READY', filesDeletedAt: null, entryPoint: { not: null } } },
    },
  ],
};

/** A category or tag a visitor may see. */
const VISIBLE = { isVisible: true, deletedAt: null } as const;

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
  publishedAt: true,
  primaryCategory: { select: CATEGORY_REF_SELECT },
  runtimeConfig: { select: { isDesktopOnly: true } },
  media: {
    where: { role: { in: [...PUBLIC_GAME_MEDIA_ROLES] }, mediaAsset: { status: 'READY' } },
    select: { role: true, mediaAsset: { select: { variants: true } } },
  },
} satisfies GameSelect;

/** The columns of the game page, `play` included. */
const PAGE_SELECT = {
  slug: true,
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
  releasedAt: true,
  publishedAt: true,
  contentUpdatedAt: true,
  playsCount: true,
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
 * The public orders (decision BE-0013). Until Phase 7 calculates popularity, trending and ratings, Popular
 * and Trending follow the admins' manual order (`sort_order`, then newest first) and Top rated puts the most
 * liked first, then the Popular order. The id ends every order, so pages never overlap.
 */
const ORDER_BY = {
  popular: [{ sortOrder: 'asc' }, { publishedAt: 'desc' }, { id: 'desc' }],
  trending: [{ sortOrder: 'asc' }, { publishedAt: 'desc' }, { id: 'desc' }],
  new: [{ publishedAt: 'desc' }, { id: 'desc' }],
  rated: [
    { likesCount: 'desc' },
    { dislikesCount: 'asc' },
    { sortOrder: 'asc' },
    { publishedAt: 'desc' },
    { id: 'desc' },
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
      orderBy: [...ORDER_BY[sort]],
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
 */
async function findRelated(database: DatabaseClient, slug: string, limit: number) {
  const ranked = await database.$queryRaw<{ id: string }[]>`
    WITH source AS (
      SELECT g.id, g.primary_category_id,
        ARRAY(
          SELECT gt.tag_id FROM game_tags gt JOIN tags t ON t.id = gt.tag_id
          WHERE gt.game_id = g.id AND t.is_visible AND t.deleted_at IS NULL
        ) AS tag_ids
      FROM games g
      WHERE g.slug = ${slug} AND g.deleted_at IS NULL
    ),
    scored AS (
      SELECT g.id, g.sort_order, g.published_at,
        (CASE WHEN g.primary_category_id = s.primary_category_id THEN 1 ELSE 0 END)
          + (SELECT count(*) FROM game_tags gt WHERE gt.game_id = g.id AND gt.tag_id = ANY(s.tag_ids))
          AS score
      FROM games g CROSS JOIN source s
      LEFT JOIN game_builds b ON b.id = g.active_build_id
      WHERE g.id <> s.id
        AND g.status = 'PUBLISHED' AND g.deleted_at IS NULL AND NOT g.is_disabled
        AND (
          (g.integration_method = 'EXTERNAL_URL' AND g.external_url IS NOT NULL)
          OR (g.integration_method <> 'EXTERNAL_URL' AND b.status = 'READY'
            AND b.files_deleted_at IS NULL AND b.entry_point IS NOT NULL)
        )
    )
    SELECT id FROM scored WHERE score > 0
    ORDER BY score DESC, sort_order ASC, published_at DESC, id DESC
    LIMIT ${limit}`;
  if (ranked.length === 0) {
    return [];
  }
  const rows = await database.game.findMany({
    where: { id: { in: ranked.map((row) => row.id) } },
    select: { id: true, ...SUMMARY_SELECT },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ranked.flatMap(({ id }) => {
    const row = byId.get(id);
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
  /** Up to `limit` public games related to this one, best first. */
  findRelated(
    database: DatabaseClient,
    slug: string,
    limit: number,
  ): Promise<PublicGameSummaryRow[]>;
}

export function createPublicGamesRepository(): PublicGamesRepository {
  return { findPage, findPublishedBySlug, findRelated };
}
