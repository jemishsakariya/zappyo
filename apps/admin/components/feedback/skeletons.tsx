import type { JSX, ReactNode } from 'react';

import { Skeleton } from '@zappyo/ui';

/*
 * Loading shapes (kyp/adminpanel/ui-ux.md section 7): grey blocks the size of the real content, never a
 * full-page spinner. Each shape sits in a `LoadingRegion`, which tells screen readers what is loading.
 */

type LoadingRegionProps = {
  /** Read by screen readers: "Loading the games". */
  label: string;
  children: ReactNode;
};

/** Wraps skeletons: `aria-busy` and a hidden "Loading …" status; the grey blocks themselves are hidden. */
export function LoadingRegion({ label, children }: LoadingRegionProps): JSX.Element {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <p role="status" className="sr-only">
        {label}
      </p>
      {children}
    </div>
  );
}

/** The page header while the page loads: a title and a line of help. */
export function PageHeaderSkeleton(): JSX.Element {
  return (
    <div className="flex flex-col gap-2 border-b border-line pb-4">
      <Skeleton className="h-7 w-64 max-w-full" />
      <Skeleton className="h-4 w-96 max-w-full" />
    </div>
  );
}

type TableSkeletonProps = {
  rows?: number;
  columns?: number;
};

/** A table while it loads: the toolbar, a header row and `rows` rows of `columns` cells. */
export function TableSkeleton({ rows = 8, columns = 4 }: TableSkeletonProps): JSX.Element {
  const cells = Array.from({ length: columns }, (_, index) => index);
  return (
    <div className="flex flex-col gap-3">
      <Skeleton className="h-10 w-72 max-w-full" />
      <div className="flex flex-col overflow-hidden rounded-lg border border-line">
        {Array.from({ length: rows + 1 }, (_, row) => (
          <div
            key={row}
            className="flex h-12 items-center gap-4 border-b border-line px-4 last:border-b-0"
          >
            {cells.map((cell) => (
              <Skeleton
                key={cell}
                className={cell === 0 ? 'h-4 flex-2' : 'hidden h-4 flex-1 md:block'}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

type FormSkeletonProps = {
  fields?: number;
};

/** A form while it loads: `fields` label-and-input pairs and the action bar. */
export function FormSkeleton({ fields = 4 }: FormSkeletonProps): JSX.Element {
  return (
    <div className="flex max-w-220 flex-col gap-5">
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-11 w-full rounded-md" />
        </div>
      ))}
      <div className="flex justify-end gap-2">
        <Skeleton className="h-10 w-24 rounded-md" />
        <Skeleton className="h-10 w-28 rounded-md" />
      </div>
    </div>
  );
}

/** A game's preview while it loads: the frame's box, so the page does not jump when the game appears. */
export function PreviewSkeleton(): JSX.Element {
  return <Skeleton className="aspect-video w-full max-w-5xl rounded-lg" />;
}
