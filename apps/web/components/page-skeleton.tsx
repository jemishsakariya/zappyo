import type { JSX } from 'react';

import { Skeleton } from '@zappyo/ui';

type GridSkeletonProps = {
  /** How many tiles to draw. */
  readonly count?: number;
  /** Accessible name of the busy region, for example "Loading games". */
  readonly label?: string;
};

/**
 * The loading pattern for lists (FE-0013): a page first checks that what it shows exists (so a missing
 * item is a real 404), then wraps its slow blocks in `<Suspense fallback={<GridSkeleton />}>`. The
 * skeleton has the size of the grid it replaces, so nothing moves when the content arrives.
 */
export function GridSkeleton({ count = 12, label = 'Loading' }: GridSkeletonProps): JSX.Element {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3.5">
      <Skeleton className="h-7 w-48" />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="flex flex-col gap-2">
            <Skeleton className="aspect-4/3 rounded-lg" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  );
}
