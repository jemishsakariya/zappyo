/** One entry of the pagination row: a page number, or a gap shown as "…". */
export type PaginationItem = { kind: 'page'; page: number } | { kind: 'gap'; key: string };

/** Up to this many pages, every page number is shown. */
const SHOW_ALL_UP_TO = 7;

/**
 * Which page numbers to show. Few pages: all of them. Many pages: the first and last page, the current
 * page and one on each side, with a gap where pages are left out. A gap that would hide only one page shows
 * that page instead.
 */
export function paginationItems(currentPage: number, totalPages: number): PaginationItem[] {
  if (totalPages <= 1) {
    return [];
  }
  if (totalPages <= SHOW_ALL_UP_TO) {
    return Array.from({ length: totalPages }, (_, index) => ({ kind: 'page', page: index + 1 }));
  }
  const shown = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  const pages = [...shown].filter((page) => page >= 1 && page <= totalPages).sort((a, b) => a - b);

  const items: PaginationItem[] = [];
  let previous = 0;
  for (const page of pages) {
    const skipped = page - previous - 1;
    if (skipped === 1) {
      items.push({ kind: 'page', page: previous + 1 });
    } else if (skipped > 1) {
      items.push({ kind: 'gap', key: `gap-after-${previous}` });
    }
    items.push({ kind: 'page', page });
    previous = page;
  }
  return items;
}
