import {
  AdminCategorySchema,
  AdminTagSchema,
  type AdminCategory,
  type AdminTag,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * The calls behind the category picker and the tag input, shared by any form that chooses categories or
 * tags (the game editor's Basic tab first). `GET /categories` answers `categories.manage` or `games.view`;
 * `GET /tags` answers `tags.manage` or `games.edit`.
 */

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
