import {
  AdminCategorySchema,
  AdminCollectionSummarySchema,
  AdminGameListItemSchema,
  AdminTagSchema,
  PAGE_SIZE_MAX,
  type AdminCategory,
  type AdminCollectionSummary,
  type AdminGameListItem,
  type AdminTag,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * The calls behind the category picker and the tag input, shared by any form that chooses categories or
 * tags (the game editor's Basic tab first). `GET /categories` answers `categories.manage` or `games.view`;
 * `GET /tags` answers `tags.manage` or `games.edit`.
 */

/** How many matching games the game picker shows at once. */
export const SHOWN_GAME_MATCHES = 20;

/** What the game picker searches by. */
export type GameSearch = {
  /** Part of the title, slug or game key; empty for every game. */
  text: string;
  /** Only games in this category (its id); every category when empty. */
  categoryId: string;
  /** Drafts and other unpublished games too; published games only when false. */
  includeDrafts: boolean;
};

/**
 * `GET /games` (`games.view`) for the game picker: games not in the bin, by title, one page of
 * `SHOWN_GAME_MATCHES`.
 */
export function searchGames(
  search: GameSearch,
  signal?: AbortSignal,
): Promise<ListResult<AdminGameListItem>> {
  return apiClient.list('/games', AdminGameListItemSchema, {
    query: {
      ...(search.text === '' ? {} : { q: search.text }),
      ...(search.categoryId === '' ? {} : { categoryId: search.categoryId }),
      ...(search.includeDrafts ? {} : { status: 'PUBLISHED' }),
      page: 1,
      pageSize: SHOWN_GAME_MATCHES,
      sort: 'title',
    },
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `GET /collections` (`collections.manage`) for a collection select: the published collections by title,
 * the first `PAGE_SIZE_MAX` of them.
 */
export function readPublishedCollections(
  signal?: AbortSignal,
): Promise<ListResult<AdminCollectionSummary>> {
  return apiClient.list('/collections', AdminCollectionSummarySchema, {
    query: { status: 'PUBLISHED', page: 1, pageSize: PAGE_SIZE_MAX, sort: 'title' },
    ...(signal === undefined ? {} : { signal }),
  });
}

/** How many matching tags the tag input shows at once. */
export const SHOWN_TAG_MATCHES = 10;

/** `GET /categories`: every category in tree order, each parent before its subcategories. */
export function readCategoryTree(signal?: AbortSignal): Promise<AdminCategory[]> {
  return apiClient.get('/categories', z.array(AdminCategorySchema), {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `GET /tags?q=…`: the tags whose name or slug holds the text, by name. One more than is shown is asked
 * for, so the input knows when more match.
 */
export function searchTags(text: string, signal?: AbortSignal): Promise<ListResult<AdminTag>> {
  return apiClient.list('/tags', AdminTagSchema, {
    query: {
      ...(text === '' ? {} : { q: text }),
      page: 1,
      pageSize: SHOWN_TAG_MATCHES + 1,
      sort: 'name',
    },
    ...(signal === undefined ? {} : { signal }),
  });
}

/** Every category by its path ("Action / Shooter"), in tree order: for selects and filters. */
export function categoryPathOptions(
  tree: readonly AdminCategory[],
): Array<{ value: string; label: string }> {
  const paths = new Map<string, string>();
  return tree.map((category) => {
    const parent = category.parentId === null ? undefined : paths.get(category.parentId);
    const path = parent === undefined ? category.name : `${parent} / ${category.name}`;
    paths.set(category.id, path);
    return { value: category.id, label: path };
  });
}
