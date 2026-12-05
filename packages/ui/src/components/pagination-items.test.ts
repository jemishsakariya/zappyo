import { describe, expect, it } from 'vitest';

import { paginationItems, type PaginationItem } from './pagination-items.js';

/** Writes the items as text, "…" for a gap, so expectations read like the row on screen. */
function asText(items: PaginationItem[]): string {
  return items.map((item) => (item.kind === 'gap' ? '…' : String(item.page))).join(' ');
}

describe('paginationItems', () => {
  it('shows nothing for one page', () => {
    expect(paginationItems(1, 1)).toEqual([]);
    expect(paginationItems(1, 0)).toEqual([]);
  });

  it('shows every page when there are few', () => {
    expect(asText(paginationItems(1, 5))).toBe('1 2 3 4 5');
    expect(asText(paginationItems(7, 7))).toBe('1 2 3 4 5 6 7');
  });

  it('keeps first, last, current and its neighbours, with gaps', () => {
    expect(asText(paginationItems(10, 20))).toBe('1 … 9 10 11 … 20');
  });

  it('shows the page instead of a gap that would hide one page', () => {
    expect(asText(paginationItems(4, 20))).toBe('1 2 3 4 5 … 20');
    expect(asText(paginationItems(17, 20))).toBe('1 … 16 17 18 19 20');
  });

  it('handles the first and last page', () => {
    expect(asText(paginationItems(1, 20))).toBe('1 2 … 20');
    expect(asText(paginationItems(20, 20))).toBe('1 … 19 20');
  });
});
