/**
 * Turns visible category rows into the public category resources (decision BE-0014). Only this file decides
 * what the public sees of a category; categories.public-mapper.test.ts checks that no internal field gets
 * through.
 */
import type { PublicUrls } from '@zappyo/storage';
import type { PublicCategory, PublicCategoryListItem } from '@zappyo/validation';

import { readyImageUrlOf } from '../../common/media/media-urls.js';
import type { PublicCategoryPageRow, PublicCategoryRow } from './categories.public-repository.js';
import { inTreeOrder } from './categories.rules.js';

type Urls = Pick<PublicUrls, 'media'>;

/** A visible category of the tree, with what the public tree needs to place it. */
export interface PublicTreeEntry {
  row: PublicCategoryRow;
  depth: number;
  parent: PublicCategoryRow | null;
}

/**
 * The public tree: visible categories in tree order. A category under a hidden (or deleted) parent is not
 * reached, so hiding a category hides everything below it.
 */
export function publicTreeOf(rows: readonly PublicCategoryRow[]): PublicTreeEntry[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return inTreeOrder(rows).map(({ node, depth }) => ({
    row: node,
    depth,
    parent: node.parentId === null ? null : (byId.get(node.parentId) ?? null),
  }));
}

export function toPublicCategoryListItem(
  { row, depth, parent }: PublicTreeEntry,
  publicUrls: Urls,
): PublicCategoryListItem {
  return {
    slug: row.slug,
    name: row.name,
    parentSlug: parent?.slug ?? null,
    depth,
    colorHue: row.colorHue,
    iconUrl: readyImageUrlOf(row.iconMedia, publicUrls),
    isFeatured: row.isFeatured,
    isIndexable: row.isIndexable,
    gamesCount: Number(row.gamesCount),
  };
}

/**
 * The category page: the tree entry, its text and banner, and its parents top first. Its `seo` block is
 * `null` here: the service adds it.
 */
export function toPublicCategory(
  entry: PublicTreeEntry,
  page: PublicCategoryPageRow,
  tree: readonly PublicTreeEntry[],
  publicUrls: Urls,
): PublicCategory {
  const byId = new Map(tree.map((item) => [item.row.id, item]));
  const ancestors: Array<{ slug: string; name: string }> = [];
  for (let current = entry.parent; current !== null;) {
    ancestors.unshift({ slug: current.slug, name: current.name });
    current = byId.get(current.id)?.parent ?? null;
  }
  return {
    // Public since Phase 7: the website's `category_view` names the category by id (decision 0030).
    id: entry.row.id,
    ...toPublicCategoryListItem(entry, publicUrls),
    descriptionHtml: page.descriptionHtml,
    bannerUrl: readyImageUrlOf(page.bannerMedia, publicUrls),
    ancestors,
    seo: null,
    faqs: [],
  };
}
