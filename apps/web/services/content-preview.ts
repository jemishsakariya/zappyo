import type { z } from 'zod';

import { IdSchema } from '@zappyo/validation';

import { apiRequest } from './api-client';
import { ApiForbiddenError, ApiNotFoundError, ApiValidationError } from './api-errors';

/** What a preview link opens: the item, a link that no longer works, or nothing. */
export type ContentPreview<Item> =
  { kind: 'item'; item: Item } | { kind: 'expired' } | { kind: 'not-found' };

/**
 * One `GET /v1/preview/…/{id}?token=` read (P4-BE-07), for a CMS page or a blog post in any status. Never
 * cached. A refused or malformed token, or none, is an expired link; an id that is not one, or an item that
 * no longer exists, is not found.
 */
export async function readContentPreview<Schema extends z.ZodType<{ data: unknown }>>(
  path: (id: string) => string,
  schema: Schema,
  id: string,
  token: string,
): Promise<ContentPreview<z.infer<Schema>['data']>> {
  if (!IdSchema.safeParse(id).success) {
    return { kind: 'not-found' };
  }
  if (token === '') {
    return { kind: 'expired' };
  }
  try {
    const response = await apiRequest(path(encodeURIComponent(id)), { schema, query: { token } });
    return { kind: 'item', item: response.data };
  } catch (error) {
    if (error instanceof ApiForbiddenError || error instanceof ApiValidationError) {
      return { kind: 'expired' };
    }
    if (error instanceof ApiNotFoundError) {
      return { kind: 'not-found' };
    }
    throw error;
  }
}
