import type { PaginationQuery } from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

/**
 * One page of a list the API sends whole (placements, ad units and campaigns are short lists with no
 * paging of their own), in the shape the shared table reads (kyp/adminpanel/conventions.md section 2).
 */
export function pageOfAll<Item>(items: readonly Item[], params: PaginationQuery): ListResult<Item> {
  const { page, pageSize } = params;
  const totalPages = Math.ceil(items.length / pageSize);
  return {
    data: items.slice((page - 1) * pageSize, page * pageSize),
    meta: { page, pageSize, total: items.length, totalPages },
  };
}
