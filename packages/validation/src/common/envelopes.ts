import { z } from 'zod';

import { PaginationMetaSchema } from './pagination.js';

/** Response schema for one item: `{ data: item }` (kyp/api-design.md section 4). */
export function dataOf<ItemSchema extends z.ZodType>(
  item: ItemSchema,
): z.ZodObject<{ data: ItemSchema }> {
  return z.object({ data: item });
}

/** Response schema for a page of items: `{ data: [items], meta: { page, pageSize, total, totalPages } }`. */
export function listOf<ItemSchema extends z.ZodType>(
  item: ItemSchema,
): z.ZodObject<{ data: z.ZodArray<ItemSchema>; meta: typeof PaginationMetaSchema }> {
  return z.object({ data: z.array(item), meta: PaginationMetaSchema });
}
