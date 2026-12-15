import type { z } from 'zod';

import { SLUG_PATTERN } from '@zappyo/validation';

import type { CacheTag } from '@/lib/cache-tags';

import { apiRequest } from './api-client';
import { ApiNotFoundError } from './api-errors';

/*
 * Shared by the catalogue services: a cached public read, and `null` for an item the public may not see.
 */

/** A cached public read of the catalogue. */
export function cachedRead<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  tags: readonly CacheTag[],
  revalidateSeconds: number,
  query?: Readonly<Record<string, string | number | undefined>>,
): Promise<z.infer<Schema>> {
  return apiRequest(path, {
    schema,
    ...(query === undefined ? {} : { query }),
    cache: { tags, revalidateSeconds },
  });
}

/**
 * One item by slug, or `null` when the slug is not a slug (the API is not asked) or the API answers `404`
 * (unknown, hidden or unpublished).
 */
export async function readItemBySlug<Item>(
  slug: string,
  read: (slug: string) => Promise<Item>,
): Promise<Item | null> {
  if (!SLUG_PATTERN.test(slug)) {
    return null;
  }
  try {
    return await read(slug);
  } catch (error) {
    if (error instanceof ApiNotFoundError) {
      return null;
    }
    throw error;
  }
}
