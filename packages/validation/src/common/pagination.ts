import { z } from 'zod';

/** Page size used when the client does not ask for one (kyp/api-design.md section 6). */
export const PAGE_SIZE_DEFAULT = 24;
/** The largest page a client may ask for. There is no "return everything" endpoint. */
export const PAGE_SIZE_MAX = 100;

/**
 * `?page=1&pageSize=24`. Query strings arrive as text, so both are converted to whole numbers.
 * A page size above the maximum is refused, not silently lowered, so the client learns the limit.
 */
export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
});

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;
