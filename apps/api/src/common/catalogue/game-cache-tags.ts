/**
 * Which website cache tags a change to games refreshes (kyp/backend/caching.md section 6). The games, builds
 * and external-source services load each game's facts inside their transaction, before and after the
 * change, and hand both to `tagsForGameChange`; the cache invalidator sends the tags after the commit.
 *
 * Rules:
 * - A game the public could not see before and cannot see after refreshes nothing: no page shows it.
 * - A game that appears or disappears (publish, hide, archive, disable, bin, restore, delete forever, a
 *   build that becomes playable or stops being playable) refreshes its page, every game list, the homepage,
 *   the category and tag lists (their counts), and the page of each category, tag and published collection
 *   it is in, before and after (and the collection list, when it is in one).
 * - A change to what a game card shows (`listing`: title, slug, images, categories, tags, badge, order)
 *   refreshes the same set.
 * - A change only the game page shows (`page`: description, runtime configuration, a new build) refreshes
 *   `game:{slug}` alone.
 * - A new slug refreshes the old and the new game page, and `seo` (redirects and the sitemap follow it).
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import { cacheTags, type CacheTag } from '@zappyo/validation';

import type { CacheInvalidator, CacheRefreshContext } from '../cache/cache-invalidator.js';

import { PUBLIC_GAME_WHERE } from './public-games.js';

/** What decides the tags of one game. */
export interface GameCacheFacts {
  slug: string;
  /** The public may see it now (`PUBLIC_GAME_WHERE`). */
  isPublic: boolean;
  categorySlugs: readonly string[];
  tagSlugs: readonly string[];
  /** Published collections that list it. */
  collectionSlugs: readonly string[];
}

/** `listing`: card data or which lists hold the game changed. `page`: only its own page changed. */
export type GameCacheChange = 'listing' | 'page';

/** `before` or `after` is `null` when the game did not exist then (created, or deleted forever). */
export function tagsForGameChange(
  before: GameCacheFacts | null,
  after: GameCacheFacts | null,
  change: GameCacheChange,
): CacheTag[] {
  const seen = [before, after].filter((facts): facts is GameCacheFacts => facts?.isPublic === true);
  if (seen.length === 0) {
    return [];
  }
  const slugChanged = before !== null && after !== null && before.slug !== after.slug;
  const visibilityChanged = (before?.isPublic ?? false) !== (after?.isPublic ?? false);
  const pages = seen.map((facts) => cacheTags.game(facts.slug));
  if (change === 'page' && !visibilityChanged && !slugChanged) {
    return unique(pages);
  }
  return unique([
    ...pages,
    cacheTags.games(),
    cacheTags.home(),
    cacheTags.categories(),
    cacheTags.tags(),
    ...seen.flatMap((facts) => [
      ...facts.categorySlugs.map(cacheTags.category),
      ...facts.tagSlugs.map(cacheTags.tag),
      ...facts.collectionSlugs.map(cacheTags.collection),
    ]),
    // The collection list shows how many games each collection holds.
    ...(seen.some((facts) => facts.collectionSlugs.length > 0) ? [cacheTags.collections()] : []),
    ...(slugChanged
      ? [cacheTags.game(before.slug), cacheTags.game(after.slug), cacheTags.seo()]
      : []),
  ]);
}

/** The tags of several games' changes, each with its own before and after. */
export function tagsForGameChanges(
  before: ReadonlyMap<string, GameCacheFacts>,
  after: ReadonlyMap<string, GameCacheFacts>,
  change: GameCacheChange,
): CacheTag[] {
  const ids = new Set([...before.keys(), ...after.keys()]);
  return unique(
    [...ids].flatMap((id) =>
      tagsForGameChange(before.get(id) ?? null, after.get(id) ?? null, change),
    ),
  );
}

function unique(tags: CacheTag[]): CacheTag[] {
  return [...new Set(tags)];
}

/**
 * Loads the facts of the given games, including those in the bin, with two queries whatever their number.
 * Games that do not exist are left out of the map.
 */
export async function loadGameCacheFacts(
  client: DatabaseClient | Transaction,
  gameIds: readonly string[],
): Promise<Map<string, GameCacheFacts>> {
  if (gameIds.length === 0) {
    return new Map();
  }
  const ids = [...new Set(gameIds)];
  const [rows, publicRows] = await Promise.all([
    client.game.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        slug: true,
        categories: { select: { category: { select: { slug: true } } } },
        tags: { select: { tag: { select: { slug: true } } } },
        collections: {
          where: { collection: { status: 'PUBLISHED', deletedAt: null } },
          select: { collection: { select: { slug: true } } },
        },
      },
    }),
    client.game.findMany({
      where: { id: { in: ids }, ...PUBLIC_GAME_WHERE },
      select: { id: true },
    }),
  ]);
  const publicIds = new Set(publicRows.map((row) => row.id));
  return new Map(
    rows.map((row) => [
      row.id,
      {
        slug: row.slug,
        isPublic: publicIds.has(row.id),
        categorySlugs: row.categories.map((link) => link.category.slug),
        tagSlugs: row.tags.map((link) => link.tag.slug),
        collectionSlugs: row.collections.map((link) => link.collection.slug),
      },
    ]),
  );
}

/**
 * Runs a change to games in one transaction and, after the commit, refreshes the website pages that show
 * them. Their facts are read before and after the change, so a game that appears, disappears or moves
 * between lists refreshes both sides; a game the public never saw refreshes nothing. A change that rolls
 * back refreshes nothing either.
 */
export async function runGameChange<Result>(
  {
    database,
    cacheInvalidator,
  }: { database: DatabaseClient; cacheInvalidator: Pick<CacheInvalidator, 'invalidate'> },
  gameIds: readonly string[],
  change: GameCacheChange,
  context: CacheRefreshContext,
  work: (transaction: Transaction) => Promise<Result>,
): Promise<Result> {
  const { result, tags } = await runInTransaction(database, async (transaction) => {
    const before = await loadGameCacheFacts(transaction, gameIds);
    const done = await work(transaction);
    const after = await loadGameCacheFacts(transaction, gameIds);
    return { result: done, tags: tagsForGameChanges(before, after, change) };
  });
  await cacheInvalidator.invalidate(tags, context);
  return result;
}
