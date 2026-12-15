/**
 * Test helpers for the list pages (P3-FE-06 to P3-FE-08). `createCatalog` writes categories, tags,
 * collections and HTML5 games straight to PostgreSQL, as admins saving them would; `removeCatalog`
 * deletes all of it. Slugs carry a random part, so runs never collide and no page of them is cached yet; names and
 * titles are fixed, so screenshots stay the same from run to run.
 */
import { randomBytes } from 'node:crypto';

import { withClient } from './database';
import { uuidV7 } from './game-state';

export type CategorySpec = {
  name: string;
  hue: number | null;
  descriptionHtml?: string;
  isVisible?: boolean;
  /** An index into the specs before this one. */
  parent?: number;
};

export type TagSpec = { name: string };

export type GameSpec = {
  title: string;
  /** Indexes into the category specs; the first is the primary category. */
  categories: readonly number[];
  /** Indexes into the tag specs. */
  tags?: readonly number[];
  /** `PUBLISHED` unless set: a draft or hidden game checks that lists leave it out. */
  status?: 'PUBLISHED' | 'DRAFT' | 'HIDDEN';
};

export type CollectionSpec = {
  title: string;
  descriptionHtml?: string;
  /** `PUBLISHED` unless set. */
  status?: 'PUBLISHED' | 'DRAFT';
  /** Indexes into the game specs, in the collection's order. */
  games: readonly number[];
};

export type CatalogSpec = {
  categories: readonly CategorySpec[];
  tags?: readonly TagSpec[];
  /**
   * In "Popular" order (the admins' manual order until Phase 7). Each game is published a minute after
   * the one before, so "Newest" lists them the other way round.
   */
  games: readonly GameSpec[];
  collections?: readonly CollectionSpec[];
};

export type CatalogItem = { id: string; slug: string; name: string };

export type Catalog = {
  suffix: string;
  categories: CatalogItem[];
  tags: CatalogItem[];
  games: CatalogItem[];
  collections: CatalogItem[];
  buildIds: string[];
};

function slugOf(name: string, suffix: string): string {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${suffix}`;
}

/** Makes the categories, tags and published games of `spec`; on failure it leaves nothing behind. */
export async function createCatalog(spec: CatalogSpec): Promise<Catalog> {
  const suffix = randomBytes(4).toString('hex');
  const item = (name: string): CatalogItem => ({ id: uuidV7(), slug: slugOf(name, suffix), name });
  const catalog: Catalog = {
    suffix,
    categories: spec.categories.map((category) => item(category.name)),
    tags: (spec.tags ?? []).map((tag) => item(tag.name)),
    games: spec.games.map((game) => item(game.title)),
    collections: (spec.collections ?? []).map((collection) => item(collection.title)),
    buildIds: spec.games.map(() => uuidV7()),
  };
  try {
    await insertCatalog(spec, catalog);
  } catch (error) {
    await removeCatalog(catalog);
    throw error;
  }
  return catalog;
}

function countOf(
  games: readonly GameSpec[],
  pick: (game: GameSpec) => readonly number[],
  index: number,
) {
  return games.filter((game) => pick(game).includes(index)).length;
}

async function insertCatalog(spec: CatalogSpec, catalog: Catalog): Promise<void> {
  await withClient(async (client) => {
    for (const [index, category] of spec.categories.entries()) {
      const parentId =
        category.parent === undefined ? null : catalog.categories[category.parent]?.id;
      await client.query(
        `insert into categories (id, slug, name, parent_id, description_html, color_hue, is_visible,
           sort_order, games_count, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())`,
        [
          catalog.categories[index]?.id,
          catalog.categories[index]?.slug,
          category.name,
          parentId,
          category.descriptionHtml ?? '',
          category.hue,
          category.isVisible ?? true,
          index,
          countOf(spec.games, (game) => game.categories, index),
        ],
      );
    }
    for (const [index, tag] of (spec.tags ?? []).entries()) {
      await client.query(
        `insert into tags (id, slug, name, games_count, updated_at) values ($1, $2, $3, $4, now())`,
        [
          catalog.tags[index]?.id,
          catalog.tags[index]?.slug,
          tag.name,
          countOf(spec.games, (game) => game.tags ?? [], index),
        ],
      );
    }

    const total = spec.games.length;
    for (const [index, game] of spec.games.entries()) {
      const record = catalog.games[index];
      const buildId = catalog.buildIds[index];
      if (record === undefined || buildId === undefined) {
        continue;
      }
      const categoryIds = game.categories.map((position) => catalog.categories[position]?.id);
      await client.query(
        `insert into games (id, game_key, slug, title, short_description, integration_method, game_type,
           status, primary_category_id, supported_devices, sort_order, updated_at)
         values ($1, $2, $3, $4, $5, 'ZIP_UPLOAD', 'HTML5', 'DRAFT', $6,
           array['DESKTOP', 'TABLET', 'PHONE'], $7, now())`,
        [
          record.id,
          `c${catalog.suffix}${String(index)}`,
          record.slug,
          game.title,
          `${game.title}: a game made for the list page tests.`,
          categoryIds[0] ?? null,
          index,
        ],
      );
      for (const categoryId of categoryIds) {
        await client.query(
          `insert into game_categories (game_id, category_id, updated_at) values ($1, $2, now())`,
          [record.id, categoryId],
        );
      }
      for (const position of game.tags ?? []) {
        await client.query(
          `insert into game_tags (game_id, tag_id, updated_at) values ($1, $2, now())`,
          [record.id, catalog.tags[position]?.id],
        );
      }
      await client.query(
        `insert into game_builds (id, game_id, version_number, status, storage_prefix, entry_point,
           detected_game_type, updated_at)
         values ($1, $2, 1, 'READY', 'games/unused/', 'index.html', 'HTML5', now())`,
        [buildId, record.id],
      );
      // A published game must have a ready build (games_published_is_playable_check), so publish last.
      await client.query(
        `update games set active_build_id = $1, status = $4::game_status,
           published_at = now() - make_interval(mins => $3) where id = $2`,
        [buildId, record.id, total - index, game.status ?? 'PUBLISHED'],
      );
    }

    for (const [index, collection] of (spec.collections ?? []).entries()) {
      const record = catalog.collections[index];
      const status = collection.status ?? 'PUBLISHED';
      await client.query(
        `insert into collections (id, slug, title, description_html, status, published_at, updated_at)
         values ($1, $2, $3, $4, $5::content_status, $6, now())`,
        [
          record?.id,
          record?.slug,
          collection.title,
          collection.descriptionHtml ?? '',
          status,
          status === 'PUBLISHED' ? new Date() : null,
        ],
      );
      for (const [position, gameIndex] of collection.games.entries()) {
        await client.query(
          `insert into collection_games (collection_id, game_id, sort_order, updated_at)
           values ($1, $2, $3, now())`,
          [record?.id, catalog.games[gameIndex]?.id, position],
        );
      }
    }
  });
}

/** Deletes everything `createCatalog` made. */
export async function removeCatalog(catalog: Catalog): Promise<void> {
  const gameIds = catalog.games.map((game) => game.id);
  const collectionIds = catalog.collections.map((collection) => collection.id);
  await withClient(async (client) => {
    await client.query(`delete from collection_games where collection_id = any($1::uuid[])`, [
      collectionIds,
    ]);
    await client.query(`delete from collections where id = any($1::uuid[])`, [collectionIds]);
    await client.query(
      `update games set active_build_id = null, status = 'DRAFT' where id = any($1::uuid[])`,
      [gameIds],
    );
    await client.query(`delete from game_builds where game_id = any($1::uuid[])`, [gameIds]);
    await client.query(`delete from game_tags where game_id = any($1::uuid[])`, [gameIds]);
    await client.query(`delete from game_categories where game_id = any($1::uuid[])`, [gameIds]);
    await client.query(`delete from games where id = any($1::uuid[])`, [gameIds]);
    await client.query(`delete from tags where id = any($1::uuid[])`, [
      catalog.tags.map((tag) => tag.id),
    ]);
    // Children first: a category's parent cannot go while it has children.
    for (const category of [...catalog.categories].reverse()) {
      await client.query(`delete from categories where id = $1`, [category.id]);
    }
  });
}
