'use client';

import type { PaginationMeta } from '@zappyo/validation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, type JSX } from 'react';

import { Button, Select } from '@zappyo/ui';

/** The page sizes an admin can choose (kyp/adminpanel/ui-ux.md section 4). */
export const PAGE_SIZE_OPTIONS = [24, 48, 96] as const;

/** "25–48 of 312". */
export function rangeText(meta: PaginationMeta, shownRows: number): string {
  if (meta.total === 0 || shownRows === 0) {
    return `0 of ${String(meta.total)}`;
  }
  const first = (meta.page - 1) * meta.pageSize + 1;
  const last = first + shownRows - 1;
  return `${first.toLocaleString('en-GB')}–${last.toLocaleString('en-GB')} of ${meta.total.toLocaleString('en-GB')}`;
}

type DataTablePaginationProps = {
  meta: PaginationMeta;
  shownRows: number;
  onPage: (page: number) => void;
  onPageSize: (pageSize: number) => void;
};

/** Under the table: the range, the page size, and Previous and Next. */
export function DataTablePagination({
  meta,
  shownRows,
  onPage,
  onPageSize,
}: DataTablePaginationProps): JSX.Element {
  const sizeId = useId();
  // A page size typed into the URL by hand (any size up to 100) still shows as chosen.
  const sizes: readonly number[] = PAGE_SIZE_OPTIONS.some((size) => size === meta.pageSize)
    ? PAGE_SIZE_OPTIONS
    : [...PAGE_SIZE_OPTIONS, meta.pageSize].sort((a, b) => a - b);
  const lastPage = Math.max(1, meta.totalPages);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 text-body-sm text-mute"
    >
      <p aria-live="polite">{rangeText(meta, shownRows)}</p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor={sizeId}>Rows per page</label>
          <Select
            id={sizeId}
            className="h-9 w-24"
            value={String(meta.pageSize)}
            onChange={(event) => {
              onPageSize(Number(event.target.value));
            }}
          >
            {sizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </Select>
        </div>
        <span>
          Page {meta.page} of {lastPage}
        </span>
        <div className="flex gap-2">
          <Button
            size="md"
            disabled={meta.page <= 1}
            onClick={() => {
              onPage(meta.page - 1);
            }}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Previous
          </Button>
          <Button
            size="md"
            disabled={meta.page >= lastPage}
            onClick={() => {
              onPage(meta.page + 1);
            }}
          >
            Next
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>
    </nav>
  );
}
