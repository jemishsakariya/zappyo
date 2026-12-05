/**
 * The shared pagination helper (kyp/backend/conventions.md section 5). Every list endpoint uses it, so
 * every list answers with the same `{ data, meta }` shape.
 */
import { PAGE_SIZE_MAX, type PaginationMeta, type PaginationQuery } from '@zappyo/validation';

import { ValidationError } from '../errors/index.js';

export interface PageWindow {
  /** Rows to skip: `(page - 1) * pageSize`. */
  skip: number;
  /** Rows to read: the page size. */
  take: number;
}

export interface Page<Item> {
  data: Item[];
  meta: PaginationMeta;
}

export function buildPaginationMeta(page: number, pageSize: number, total: number): PaginationMeta {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

/**
 * Load one page. `load` receives the window and returns the page's items and the total count, normally
 * from one repository call that runs both queries.
 */
export async function paginate<Item>(
  { page, pageSize }: PaginationQuery,
  load: (window: PageWindow) => Promise<{ items: Item[]; total: number }>,
): Promise<Page<Item>> {
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1) {
    throw new ValidationError(
      'VALIDATION_ERROR',
      'Page and page size must be whole numbers from 1.',
    );
  }
  if (pageSize > PAGE_SIZE_MAX) {
    throw new ValidationError('VALIDATION_ERROR', `Page size must be at most ${PAGE_SIZE_MAX}.`);
  }
  const { items, total } = await load({ skip: (page - 1) * pageSize, take: pageSize });
  return { data: items, meta: buildPaginationMeta(page, pageSize, total) };
}
